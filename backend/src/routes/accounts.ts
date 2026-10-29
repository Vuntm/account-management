import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { accessible, EDIT, httpError, MANAGE, requirePerm, VIEW } from '../access.ts';
import { decrypt, encrypt } from '../crypto.ts';
import { db } from '../db/index.ts';
import { accounts, accountShares, groups, users } from '../db/schema.ts';

const uuid = { type: 'string', format: 'uuid' } as const;
const idParam = { type: 'object', properties: { id: uuid }, required: ['id'] } as const;
const uuidList = { type: 'array', items: uuid, maxItems: 500, uniqueItems: true } as const;
const permission = { type: 'integer', minimum: VIEW, maximum: MANAGE } as const;
const accountFields = {
  url: { type: 'string', minLength: 1, maxLength: 2048 },
  loginUrl: { type: 'string', maxLength: 2048 },
  username: { type: 'string', maxLength: 256 },
  email: { type: 'string', maxLength: 254 },
  password: { type: 'string', minLength: 1, maxLength: 1024 },
} as const;

type AccountBody = { url: string; loginUrl?: string; username?: string; email?: string; password: string };

function originOf(url: string): string {
  try {
    const { origin } = new URL(url);
    if (origin === 'null') throw new Error();
    return origin;
  } catch {
    throw httpError(400, 'Invalid url');
  }
}

export default async function accountRoutes(app: FastifyInstance) {
  // List without passwords; ?origin= narrows to one site for autofill.
  app.get<{ Querystring: { origin?: string } }>(
    '/accounts',
    { schema: { querystring: { type: 'object', properties: { origin: { type: 'string' } } } } },
    async (req) => {
      const { rows } = await db.execute(sql`
        select a.id, a.url, a.login_url as "loginUrl", a.origin, a.username, a.email, a.owner_id as "ownerId", u.email as "ownerEmail",
               a.created_at as "createdAt", a.updated_at as "updatedAt", p.perm as "permission",
               (select max(e.created_at) from login_events e where e.account_id = a.id) as "lastLoginAt"
        from accounts a
        join ${accessible(req.user.id)} p on p.account_id = a.id
        join users u on u.id = a.owner_id
        ${req.query.origin ? sql`where a.origin = ${req.query.origin}` : sql``}
        order by a.origin, a.username`);
      return rows;
    },
  );

  app.get<{ Params: { id: string } }>('/accounts/:id', { schema: { params: idParam } }, async (req) => {
    const perm = await requirePerm(req.user.id, req.params.id, VIEW);
    const [row] = await db.select().from(accounts).where(eq(accounts.id, req.params.id));
    const { passwordEnc, ...rest } = row;
    return { ...rest, password: decrypt(passwordEnc), permission: perm };
  });

  app.post<{ Body: AccountBody }>(
    '/accounts',
    { schema: { body: { type: 'object', properties: accountFields, required: ['url', 'password'] } } },
    async (req, reply) => {
      const { url, loginUrl, username = '', email = '', password } = req.body;
      if (loginUrl) originOf(loginUrl);
      const [created] = await db
        .insert(accounts)
        .values({ ownerId: req.user.id, url, loginUrl: loginUrl || url, origin: originOf(url), username, email, passwordEnc: encrypt(password) })
        .returning({ id: accounts.id });
      return reply.code(201).send(created);
    },
  );

  app.patch<{ Params: { id: string }; Body: Partial<AccountBody> }>(
    '/accounts/:id',
    { schema: { params: idParam, body: { type: 'object', properties: accountFields } } },
    async (req) => {
      await requirePerm(req.user.id, req.params.id, EDIT);
      const { url, loginUrl, password, ...rest } = req.body;
      if (loginUrl) originOf(loginUrl);
      await db
        .update(accounts)
        .set({
          ...rest,
          ...(url ? { url, origin: originOf(url) } : {}),
          // Empty string means "same as url"; resolve it here so the stored value is always a usable page.
          ...(loginUrl !== undefined ? { loginUrl: loginUrl || url || sql`url` } : {}),
          ...(password ? { passwordEnc: encrypt(password) } : {}),
          updatedAt: new Date(),
        })
        .where(eq(accounts.id, req.params.id));
      return { ok: true };
    },
  );

  app.delete<{ Params: { id: string } }>('/accounts/:id', { schema: { params: idParam } }, async (req) => {
    await requirePerm(req.user.id, req.params.id, MANAGE);
    await db.delete(accounts).where(eq(accounts.id, req.params.id));
    return { ok: true };
  });

  app.get<{ Params: { id: string } }>('/accounts/:id/shares', { schema: { params: idParam } }, async (req) => {
    await requirePerm(req.user.id, req.params.id, MANAGE);
    return db
      .select({
        id: accountShares.id,
        permission: accountShares.permission,
        userId: accountShares.userId,
        userEmail: users.email,
        groupId: accountShares.groupId,
        groupName: groups.name,
      })
      .from(accountShares)
      .leftJoin(users, eq(users.id, accountShares.userId))
      .leftJoin(groups, eq(groups.id, accountShares.groupId))
      .where(eq(accountShares.accountId, req.params.id));
  });

  // Bulk share: every account x every target. All-or-nothing: caller must MANAGE every account.
  app.post<{ Body: { accountIds: string[]; userIds?: string[]; groupIds?: string[]; permission: number } }>(
    '/shares',
    {
      schema: {
        body: {
          type: 'object',
          properties: { accountIds: { ...uuidList, minItems: 1 }, userIds: uuidList, groupIds: uuidList, permission },
          required: ['accountIds', 'permission'],
        },
      },
    },
    async (req) => {
      const { accountIds, userIds = [], groupIds = [], permission: perm } = req.body;
      const { rows } = await db.execute<{ n: number }>(sql`
        select count(*)::int as n from ${accessible(req.user.id)} p
        where p.perm >= ${MANAGE} and p.account_id in (${sql.join(accountIds.map((id) => sql`${id}`), sql`, `)})`);
      if (rows[0].n !== accountIds.length) throw httpError(403, 'You must have manage permission on every account');

      const userRows = accountIds.flatMap((accountId) => userIds.map((userId) => ({ accountId, userId, permission: perm })));
      const groupRows = accountIds.flatMap((accountId) => groupIds.map((groupId) => ({ accountId, groupId, permission: perm })));
      await db.transaction(async (tx) => {
        if (userRows.length) {
          await tx.insert(accountShares).values(userRows).onConflictDoUpdate({
            target: [accountShares.accountId, accountShares.userId],
            set: { permission: perm },
          });
        }
        if (groupRows.length) {
          await tx.insert(accountShares).values(groupRows).onConflictDoUpdate({
            target: [accountShares.accountId, accountShares.groupId],
            set: { permission: perm },
          });
        }
      });
      return { shared: userRows.length + groupRows.length };
    },
  );

  app.delete<{ Params: { id: string } }>('/shares/:id', { schema: { params: idParam } }, async (req) => {
    const [share] = await db.select().from(accountShares).where(eq(accountShares.id, req.params.id));
    if (!share) throw httpError(404, 'Share not found');
    await requirePerm(req.user.id, share.accountId, MANAGE);
    await db.delete(accountShares).where(eq(accountShares.id, share.id));
    return { ok: true };
  });
}
