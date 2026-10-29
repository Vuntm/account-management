import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { test } from 'node:test';

process.env.VAULT_KEY = randomBytes(32).toString('base64');
const { decrypt, encrypt, hashPassword, verifyPassword } = await import('./crypto.ts');

test('encrypt/decrypt round-trips and uses a fresh IV', () => {
  const a = encrypt('Mật khẩu@123');
  assert.equal(decrypt(a), 'Mật khẩu@123');
  assert.notEqual(a, encrypt('Mật khẩu@123'));
});

test('tampered ciphertext is rejected', () => {
  const buf = Buffer.from(encrypt('secret').slice(3), 'base64');
  buf[buf.length - 1] ^= 1;
  assert.throws(() => decrypt('v1:' + buf.toString('base64')));
});

test('password hashing verifies only the right password', async () => {
  const h = await hashPassword('correct horse');
  assert.equal(await verifyPassword('correct horse', h), true);
  assert.equal(await verifyPassword('wrong horse', h), false);
});

test('legacy hashes without stored parameters still verify', async () => {
  const salt = randomBytes(16);
  const legacy = `scrypt:${salt.toString('base64')}:${scryptSync('old pw', salt, 64).toString('base64')}`;
  assert.equal(await verifyPassword('old pw', legacy), true);
  assert.equal(await verifyPassword('new pw', legacy), false);
});
