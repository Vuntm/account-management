import { and, asc, count, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { httpError, MANAGE, VIEW } from '../access.ts';
import { db } from '../db/index.ts';
import { groupMembers, groups, users } from '../db/schema.ts';

const uuid = { type: 'string', format: 'uuid' } as const;
const idParam = { type: 'object', properties: { id: uuid }, required: ['id'] } as const;
const nameBody = {
  type: 'object',
  properties: { name: { type: 'string', minLength: 1, maxLength: 100 } },
  required: ['name'],
} as const;

async function membership(userId: string, groupId: string) {
  const [m] = await db
    .select()
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)));
  return m;
}

/** Group admins and system admins may change a group; plain members may only read it. */
async function requireGroupAdmin(req: FastifyRequest, groupId: string) {
  if (req.user.role === 'admin') return;
  if (!(await membership(req.user.id, groupId))?.isAdmin) throw httpError(403, 'Group admin only');
}

export default async function groupRoutes(app: FastifyInstance) {
  // System admins see every group; others see the groups they belong to.
  app.get('/groups', async (req) => {
    const memberCount = db
      .select({ groupId: groupMembers.groupId, n: count().as('n') })
      .from(groupMembers)
      .groupBy(groupMembers.groupId)
      .as('mc');
    const rows = await db
      .select({
        id: groups.id,
        name: groups.name,
        memberCount: memberCount.n,
        myPermission: groupMembers.permission,
        isAdmin: groupMembers.isAdmin,
      })
      .from(groups)
      .leftJoin(memberCount, eq(memberCount.groupId, groups.id))
      .leftJoin(groupMembers, and(eq(groupMembers.groupId, groups.id), eq(groupMembers.userId, req.user.id)))
      .orderBy(asc(groups.name));
    return req.user.role === 'admin' ? rows : rows.filter((g) => g.myPermission !== null);
  });

  app.post<{ Body: { name: string } }>('/groups', { schema: { body: nameBody } }, async (req, reply) => {
    const group = await db.transaction(async (tx) => {
      const [g] = await tx.insert(groups).values({ name: req.body.name }).returning();
      await tx.insert(groupMembers).values({ groupId: g.id, userId: req.user.id, permission: MANAGE, isAdmin: true });
      return g;
    });
    return reply.code(201).send(group);
  });

  app.patch<{ Params: { id: string }; Body: { name: string } }>(
    '/groups/:id',
    { schema: { params: idParam, body: nameBody } },
    async (req) => {
      await requireGroupAdmin(req, req.params.id);
      await db.update(groups).set({ name: req.body.name }).where(eq(groups.id, req.params.id));
      return { ok: true };
    },
  );

  app.delete<{ Params: { id: string } }>('/groups/:id', { schema: { params: idParam } }, async (req) => {
    await requireGroupAdmin(req, req.params.id);
    await db.delete(groups).where(eq(groups.id, req.params.id));
    return { ok: true };
  });

  app.get<{ Params: { id: string } }>('/groups/:id/members', { schema: { params: idParam } }, async (req) => {
    if (req.user.role !== 'admin' && !(await membership(req.user.id, req.params.id))) {
      throw httpError(404, 'Group not found');
    }
    return db
      .select({
        userId: users.id,
        email: users.email,
        name: users.name,
        permission: groupMembers.permission,
        isAdmin: groupMembers.isAdmin,
      })
      .from(groupMembers)
      .innerJoin(users, eq(users.id, groupMembers.userId))
      .where(eq(groupMembers.groupId, req.params.id))
      .orderBy(asc(users.email));
  });

  // Add or update several members at once with the same permission.
  app.put<{ Params: { id: string }; Body: { userIds: string[]; permission: number; isAdmin?: boolean } }>(
    '/groups/:id/members',
    {
      schema: {
        params: idParam,
        body: {
          type: 'object',
          properties: {
            userIds: { type: 'array', items: uuid, minItems: 1, maxItems: 500, uniqueItems: true },
            permission: { type: 'integer', minimum: VIEW, maximum: MANAGE },
            isAdmin: { type: 'boolean' },
          },
          required: ['userIds', 'permission'],
        },
      },
    },
    async (req) => {
      await requireGroupAdmin(req, req.params.id);
      const { userIds, permission, isAdmin = false } = req.body;
      await db
        .insert(groupMembers)
        .values(userIds.map((userId) => ({ groupId: req.params.id, userId, permission, isAdmin })))
        .onConflictDoUpdate({
          target: [groupMembers.groupId, groupMembers.userId],
          set: { permission, isAdmin },
        });
      return { ok: true };
    },
  );

  app.delete<{ Params: { id: string; userId: string } }>(
    '/groups/:id/members/:userId',
    {
      schema: {
        params: { type: 'object', properties: { id: uuid, userId: uuid }, required: ['id', 'userId'] },
      },
    },
    async (req) => {
      await requireGroupAdmin(req, req.params.id);
      await db
        .delete(groupMembers)
        .where(and(eq(groupMembers.groupId, req.params.id), eq(groupMembers.userId, req.params.userId)));
      return { ok: true };
    },
  );
}
