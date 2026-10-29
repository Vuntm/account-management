import { asc, count, eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { authenticate, httpError, requireAdmin } from '../access.ts';
import { hashPassword, verifyPassword } from '../crypto.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

const publicUser = { id: users.id, email: users.email, name: users.name, role: users.role, active: users.active };
const email = { type: 'string', format: 'email', maxLength: 254 } as const;
const password = { type: 'string', minLength: 8, maxLength: 256 } as const;
const idParam = { type: 'object', properties: { id: { type: 'string', format: 'uuid' } }, required: ['id'] } as const;

// Brute-force guard: 10 failed logins per IP per 15 minutes. Only failures count, so an office behind one NAT is not throttled.
// ponytail: in-memory per process; use @fastify/rate-limit + Redis if the API ever runs on several instances.
const LOGIN_FAILS = 10;
const LOGIN_WINDOW_MS = 15 * 60_000;
const loginFails = new Map<string, { n: number; until: number }>();
function recordLoginFail(ip: string) {
  const now = Date.now();
  for (const [k, v] of loginFails) if (v.until <= now) loginFails.delete(k);
  const f = loginFails.get(ip) ?? { n: 0, until: now + LOGIN_WINDOW_MS };
  f.n++;
  loginFails.set(ip, f);
}

export default async function userRoutes(app: FastifyInstance) {
  app.post<{ Body: { email: string; password: string } }>(
    '/auth/login',
    {
      config: { public: true },
      schema: {
        body: {
          type: 'object',
          properties: { email: { type: 'string' }, password: { type: 'string' } },
          required: ['email', 'password'],
        },
      },
    },
    async (req) => {
      const fails = loginFails.get(req.ip);
      if (fails && fails.n >= LOGIN_FAILS && fails.until > Date.now()) {
        throw httpError(429, 'Too many failed logins, try again later');
      }
      const [user] = await db.select().from(users).where(eq(users.email, req.body.email.toLowerCase()));
      if (!user || !user.active || !(await verifyPassword(req.body.password, user.passwordHash))) {
        recordLoginFail(req.ip);
        throw httpError(401, 'Invalid email or password');
      }
      loginFails.delete(req.ip);
      const token = app.jwt.sign({ sub: user.id });
      return { token, user: { id: user.id, email: user.email, name: user.name, role: user.role } };
    },
  );

  app.get('/me', async (req) => req.user);

  app.patch<{ Body: { name?: string; currentPassword?: string; newPassword?: string } }>(
    '/me',
    {
      schema: {
        body: {
          type: 'object',
          properties: { name: { type: 'string', maxLength: 100 }, currentPassword: { type: 'string' }, newPassword: password },
        },
      },
    },
    async (req) => {
      const patch: Partial<typeof users.$inferInsert> = {};
      if (req.body.name !== undefined) patch.name = req.body.name;
      if (req.body.newPassword) {
        const [me] = await db.select().from(users).where(eq(users.id, req.user.id));
        if (!(await verifyPassword(req.body.currentPassword ?? '', me.passwordHash))) {
          throw httpError(400, 'Current password is incorrect');
        }
        patch.passwordHash = await hashPassword(req.body.newPassword);
      }
      if (Object.keys(patch).length) await db.update(users).set(patch).where(eq(users.id, req.user.id));
      return { ok: true };
    },
  );

  // Everyone needs the list to pick share targets; only admins see disabled users.
  app.get('/users', async (req) => {
    const rows = await db.select(publicUser).from(users).orderBy(asc(users.email));
    return req.user.role === 'admin' ? rows : rows.filter((u) => u.active);
  });

  // Public only while the table is empty: the first user bootstraps the system as admin.
  app.post<{ Body: { email: string; password: string; name?: string; role?: 'admin' | 'user' } }>(
    '/users',
    {
      config: { public: true },
      schema: {
        body: {
          type: 'object',
          properties: { email, password, name: { type: 'string', maxLength: 100 }, role: { enum: ['admin', 'user'] } },
          required: ['email', 'password'],
        },
      },
    },
    async (req, reply) => {
      const created = await db.transaction(async (tx) => {
        // Serialises inserts so two simultaneous first requests cannot both bootstrap as admin.
        await tx.execute(sql`lock table users in share row exclusive mode`);
        const [{ total }] = await tx.select({ total: count() }).from(users);
        const bootstrap = total === 0;
        if (!bootstrap) {
          await authenticate(req);
          requireAdmin(req);
        }
        const [row] = await tx
          .insert(users)
          .values({
            email: req.body.email.toLowerCase(),
            name: req.body.name ?? '',
            passwordHash: await hashPassword(req.body.password),
            role: bootstrap ? 'admin' : (req.body.role ?? 'user'),
          })
          .onConflictDoNothing()
          .returning(publicUser);
        return row;
      });
      if (!created) throw httpError(409, 'Email already exists');
      return reply.code(201).send(created);
    },
  );

  app.patch<{ Params: { id: string }; Body: { name?: string; role?: 'admin' | 'user'; active?: boolean; password?: string } }>(
    '/users/:id',
    {
      schema: {
        params: idParam,
        body: {
          type: 'object',
          properties: {
            name: { type: 'string', maxLength: 100 },
            role: { enum: ['admin', 'user'] },
            active: { type: 'boolean' },
            password,
          },
        },
      },
    },
    async (req) => {
      requireAdmin(req);
      const { password: pw, ...rest } = req.body;
      if (!pw && !Object.keys(rest).length) throw httpError(400, 'Nothing to update');
      if (req.params.id === req.user.id && (rest.role === 'user' || rest.active === false)) {
        throw httpError(400, 'You cannot demote or disable yourself');
      }
      const [updated] = await db
        .update(users)
        .set({ ...rest, ...(pw ? { passwordHash: await hashPassword(pw) } : {}) })
        .where(eq(users.id, req.params.id))
        .returning(publicUser);
      if (!updated) throw httpError(404, 'User not found');
      return updated;
    },
  );
}
