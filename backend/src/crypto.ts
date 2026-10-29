import { createCipheriv, createDecipheriv, randomBytes, scrypt, type ScryptOptions, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number, opts: ScryptOptions) => Promise<Buffer>;
// OWASP-level cost (~0.5 s) at ~33 MB per hash, so a few concurrent logins fit in a small container.
// Parameters are stored in the hash, so they can be raised later without breaking existing users.
const SCRYPT = { N: 32768, r: 8, p: 3 };
const MAXMEM = 64 * 1024 * 1024;

let key: Buffer | undefined;
function vaultKey() {
  key ??= Buffer.from(process.env.VAULT_KEY ?? '', 'base64');
  if (key.length !== 32) throw new Error('VAULT_KEY must be 32 bytes, base64-encoded');
  return key;
}

// Format: "v1:" + base64(iv[12] | tag[16] | ciphertext). The prefix leaves room for key rotation.
export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', vaultKey(), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return 'v1:' + Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

export function decrypt(stored: string): string {
  if (!stored.startsWith('v1:')) throw new Error('unknown ciphertext version');
  const buf = Buffer.from(stored.slice(3), 'base64');
  const decipher = createDecipheriv('aes-256-gcm', vaultKey(), buf.subarray(0, 12));
  decipher.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString('utf8');
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 64, { ...SCRYPT, maxmem: MAXMEM });
  return `scrypt:${SCRYPT.N}:${SCRYPT.r}:${SCRYPT.p}:${salt.toString('base64')}:${hash.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split(':');
  // Legacy "scrypt:salt:hash" rows were made with Node's defaults.
  const [N, r, p, salt, hash] =
    parts.length === 6 ? [Number(parts[1]), Number(parts[2]), Number(parts[3]), parts[4], parts[5]] : [16384, 8, 1, parts[1], parts[2]];
  const expected = Buffer.from(hash, 'base64');
  const actual = await scryptAsync(password, Buffer.from(salt, 'base64'), expected.length, { N, r, p, maxmem: MAXMEM });
  return timingSafeEqual(actual, expected);
}
