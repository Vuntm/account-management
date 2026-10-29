import { type SQL, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { accessible, MANAGE, requirePerm, VIEW } from '../access.ts';
import { db } from '../db/index.ts';
import { loginEvents } from '../db/schema.ts';

const uuid = { type: 'string', format: 'uuid' } as const;

type EventQuery = { accountId?: string; userId?: string; from?: string; to?: string; limit: number; offset: number };

export default async function eventRoutes(app: FastifyInstance) {
  // Sent by the extension when a login form is submitted with a saved account.
  app.post<{ Body: { accountId: string; url: string } }>(
    '/events',
    {
      schema: {
        body: {
          type: 'object',
          properties: { accountId: uuid, url: { type: 'string', maxLength: 2048 } },
          required: ['accountId', 'url'],
        },
      },
    },
    async (req, reply) => {
      await requirePerm(req.user.id, req.body.accountId, VIEW);
      await db.insert(loginEvents).values({
        accountId: req.body.accountId,
        userId: req.user.id,
        url: req.body.url,
        ip: req.ip,
        userAgent: req.headers['user-agent'] ?? '',
      });
      return reply.code(201).send({ ok: true });
    },
  );

  // Admins see everything; others see their own logins plus logins on accounts they manage.
  app.get<{ Querystring: EventQuery }>(
    '/events',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            accountId: uuid,
            userId: uuid,
            from: { type: 'string', format: 'date-time' },
            to: { type: 'string', format: 'date-time' },
            limit: { type: 'integer', minimum: 1, maximum: 500, default: 50 },
            offset: { type: 'integer', minimum: 0, default: 0 },
          },
        },
      },
    },
    async (req) => {
      const { accountId, userId, from, to, limit, offset } = req.query;
      const where: SQL[] = [sql`true`];
      if (req.user.role !== 'admin') {
        where.push(sql`(e.user_id = ${req.user.id} or e.account_id in (
          select account_id from ${accessible(req.user.id)} p where p.perm >= ${MANAGE}))`);
      }
      if (accountId) where.push(sql`e.account_id = ${accountId}`);
      if (userId) where.push(sql`e.user_id = ${userId}`);
      if (from) where.push(sql`e.created_at >= ${from}`);
      if (to) where.push(sql`e.created_at < ${to}`);
      const filter = sql.join(where, sql` and `);

      const [{ rows }, { rows: totals }] = await Promise.all([
        db.execute(sql`
          select e.id, e.url, e.ip, e.user_agent as "userAgent", e.created_at as "createdAt",
                 e.account_id as "accountId", a.origin, a.username,
                 e.user_id as "userId", u.email as "userEmail"
          from login_events e
          left join accounts a on a.id = e.account_id
          join users u on u.id = e.user_id
          where ${filter}
          order by e.created_at desc
          limit ${limit} offset ${offset}`),
        db.execute<{ n: number }>(sql`select count(*)::int as n from login_events e where ${filter}`),
      ]);
      return { items: rows, total: totals[0].n };
    },
  );
}
