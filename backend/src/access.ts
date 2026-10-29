import { eq, sql } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import { db } from './db/index.ts';
import { users } from './db/schema.ts';

export const VIEW = 1;
export const EDIT = 2;
export const MANAGE = 3;

export const httpError = (statusCode: number, message: string) => Object.assign(new Error(message), { statusCode });

/**
 * Subquery (account_id, perm) of every account the user can reach.
 * Owner and system admin get MANAGE; a direct share gives its permission; a group share gives
 * MIN(share permission, member permission). Multiple paths take the MAX.
 * Computed live, so removing a member or share (or the admin role) revokes access immediately.
 */
export const accessible = (userId: string) => sql`(
  select account_id, max(perm)::int as perm from (
    select id as account_id, ${MANAGE}::int as perm from accounts where owner_id = ${userId}
    union all
    select id, ${MANAGE}::int from accounts
      where exists (select 1 from users where id = ${userId} and role = 'admin')
    union all
    select account_id, permission from account_shares where user_id = ${userId}
    union all
    select s.account_id, least(s.permission, m.permission) from account_shares s
      join group_members m on m.group_id = s.group_id
      where m.user_id = ${userId}
  ) t group by account_id
)`;

export async function permissionOf(userId: string, accountId: string): Promise<number> {
  const { rows } = await db.execute<{ perm: number }>(
    sql`select perm from ${accessible(userId)} a where account_id = ${accountId}`,
  );
  return rows[0]?.perm ?? 0;
}

/** 404 when the user cannot see the account at all, 403 when the level is too low. */
export async function requirePerm(userId: string, accountId: string, min: number) {
  const perm = await permissionOf(userId, accountId);
  if (perm === 0) throw httpError(404, 'Account not found');
  if (perm < min) throw httpError(403, 'Insufficient permission');
  return perm;
}

export type AuthUser = { id: string; email: string; name: string; role: 'admin' | 'user' };

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string };
    user: AuthUser;
  }
}

declare module 'fastify' {
  interface FastifyContextConfig {
    public?: boolean;
  }
}

/** Verifies the bearer token and reloads the user, so disabling a user or changing a role applies at once. */
export async function authenticate(req: FastifyRequest) {
  let sub: string;
  try {
    ({ sub } = await req.jwtVerify<{ sub: string }>());
  } catch {
    throw httpError(401, 'Unauthorized');
  }
  const [user] = await db
    .select({ id: users.id, email: users.email, name: users.name, role: users.role, active: users.active })
    .from(users)
    .where(eq(users.id, sub));
  if (!user?.active) throw httpError(401, 'Unauthorized');
  req.user = { id: user.id, email: user.email, name: user.name, role: user.role };
}

export function requireAdmin(req: FastifyRequest) {
  if (req.user.role !== 'admin') throw httpError(403, 'Admin only');
}
