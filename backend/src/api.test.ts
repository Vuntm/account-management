// Integration test for auth + permission rules. Needs DATABASE_URL (local Postgres with migrations applied).
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { buildApp } from './app.ts';
import { hashPassword } from './crypto.ts';
import { db } from './db/index.ts';
import { users } from './db/schema.ts';

const app = buildApp();
after(async () => {
  await app.close();
  await db.$client.end();
});

const tag = randomUUID().slice(0, 8);
const pw = 'password-123';

async function call(token: string | null, method: string, url: string, payload?: object) {
  const res = await app.inject({
    method: method as 'GET',
    url,
    payload,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  return { status: res.statusCode, body: res.body ? res.json() : undefined };
}

async function login(email: string) {
  const res = await call(null, 'POST', '/auth/login', { email, password: pw });
  assert.equal(res.status, 200);
  return res.body.token as string;
}

test('sharing and group permissions', async () => {
  const adminEmail = `admin-${tag}@test.local`;
  await db.insert(users).values({ email: adminEmail, passwordHash: await hashPassword(pw), role: 'admin' });
  const admin = await login(adminEmail);

  const b = (await call(admin, 'POST', '/users', { email: `b-${tag}@test.local`, password: pw })).body;
  const c = (await call(admin, 'POST', '/users', { email: `c-${tag}@test.local`, password: pw })).body;
  const tokB = await login(b.email);
  const tokC = await login(c.email);
  assert.equal((await call(tokB, 'POST', '/users', { email: `x-${tag}@test.local`, password: pw })).status, 403);

  const origin = `https://${tag}.example.com`;
  const acc = (await call(admin, 'POST', '/accounts', { url: `${origin}/login`, username: 'bob', password: 's3cret' })).body;
  assert.equal((await call(tokC, 'GET', `/accounts/${acc.id}`)).status, 404);
  // loginUrl defaults to url, must be a valid URL when given, and an empty string resets it to url.
  assert.equal((await call(admin, 'GET', `/accounts/${acc.id}`)).body.loginUrl, `${origin}/login`);
  assert.equal((await call(admin, 'PATCH', `/accounts/${acc.id}`, { loginUrl: 'not a url' })).status, 400);
  await call(admin, 'PATCH', `/accounts/${acc.id}`, { loginUrl: `${origin}/sso` });
  assert.equal((await call(admin, 'GET', `/accounts/${acc.id}`)).body.loginUrl, `${origin}/sso`);
  await call(admin, 'PATCH', `/accounts/${acc.id}`, { loginUrl: '' });
  assert.equal((await call(admin, 'GET', `/accounts/${acc.id}`)).body.loginUrl, `${origin}/login`);

  // Group share EDIT, member VIEW -> effective VIEW.
  const group = (await call(admin, 'POST', '/groups', { name: `g-${tag}` })).body;
  await call(admin, 'PUT', `/groups/${group.id}/members`, { userIds: [b.id], permission: 1 });
  await call(admin, 'POST', '/shares', { accountIds: [acc.id], groupIds: [group.id], permission: 2 });
  const seen = await call(tokB, 'GET', `/accounts/${acc.id}`);
  assert.equal(seen.body.permission, 1);
  assert.equal(seen.body.password, 's3cret');
  assert.equal((await call(tokB, 'PATCH', `/accounts/${acc.id}`, { username: 'x' })).status, 403);
  assert.equal((await call(tokB, 'POST', '/shares', { accountIds: [acc.id], userIds: [c.id], permission: 1 })).status, 403);

  // Direct MANAGE share wins (max over paths); B can now re-share.
  await call(admin, 'POST', '/shares', { accountIds: [acc.id], userIds: [b.id], permission: 3 });
  assert.equal((await call(tokB, 'POST', '/shares', { accountIds: [acc.id], userIds: [c.id], permission: 1 })).status, 200);

  const list = (await call(tokC, 'GET', `/accounts?origin=${encodeURIComponent(origin)}`)).body;
  assert.equal(list.length, 1);
  assert.equal(list[0].password, undefined);

  assert.equal((await call(tokC, 'POST', '/events', { accountId: acc.id, url: `${origin}/login` })).status, 201);
  assert.equal((await call(admin, 'GET', `/events?accountId=${acc.id}`)).body.total, 1);
  assert.ok((await call(admin, 'GET', `/accounts?origin=${encodeURIComponent(origin)}`)).body[0].lastLoginAt);
  assert.equal((await call(tokB, 'GET', `/events?accountId=${acc.id}`)).body.total, 1);

  // Revoking every path removes access immediately.
  const shares = (await call(admin, 'GET', `/accounts/${acc.id}/shares`)).body as { id: string; userId: string }[];
  await call(admin, 'DELETE', `/shares/${shares.find((s) => s.userId === b.id)!.id}`);
  await call(admin, 'DELETE', `/groups/${group.id}/members/${b.id}`);
  assert.equal((await call(tokB, 'GET', `/accounts/${acc.id}`)).status, 404);
  assert.equal((await call(tokB, 'GET', `/events?accountId=${acc.id}`)).body.total, 0);

  // System admin has MANAGE on every account, even one it never created or was shared.
  const own = (await call(tokB, 'POST', '/accounts', { url: `${origin}/b`, username: 'b', password: 'b-pw' })).body;
  assert.equal((await call(admin, 'GET', `/accounts/${own.id}`)).body.permission, 3);
  assert.equal((await call(tokC, 'GET', `/accounts/${own.id}`)).status, 404);

  // Disabled users lose their token immediately.
  await call(admin, 'PATCH', `/users/${c.id}`, { active: false });
  assert.equal((await call(tokC, 'GET', '/me')).status, 401);

  // Error handler: validation stays 400 with its message, a missing FK target is 400 instead of a leaky 500.
  const bad = await call(admin, 'POST', '/users', { email: 'not-an-email', password: pw });
  assert.equal(bad.status, 400);
  assert.match(bad.body.message, /email/);
  assert.equal((await call(admin, 'POST', '/shares', { accountIds: [acc.id], userIds: [randomUUID()], permission: 1 })).status, 400);

  // Login brute-force guard: 10 failures from one IP, then 429. Runs last so it cannot block the logins above.
  for (let i = 0; i < 10; i++) await call(null, 'POST', '/auth/login', { email: `nobody-${tag}@test.local`, password: pw });
  assert.equal((await call(null, 'POST', '/auth/login', { email: adminEmail, password: pw })).status, 429);
});
