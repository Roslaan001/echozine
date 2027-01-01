import { scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);

export async function hashPassphrase(passphrase, salt) {
  return Buffer.from(await scrypt(passphrase, Buffer.from(salt, 'hex'), 32)).toString('hex');
}

export async function verifyPassphrase(passphrase, salt, expectedHash) {
  if (typeof passphrase !== 'string'
    || typeof salt !== 'string' || !/^[0-9a-f]{32}$/i.test(salt)
    || typeof expectedHash !== 'string' || !/^[0-9a-f]{64}$/i.test(expectedHash)) return false;
  const actualHash = await hashPassphrase(passphrase, salt);
  return timingSafeEqual(Buffer.from(actualHash, 'hex'), Buffer.from(expectedHash, 'hex'));
}
