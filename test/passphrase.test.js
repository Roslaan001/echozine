import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassphrase, verifyPassphrase } from '../infra/media-api/src/passphrase.mjs';

test('passphrases verify only against their salted scrypt digest', async () => {
  const salt = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
  const digest = await hashPassphrase('private phrase for test', salt);
  assert.equal(await verifyPassphrase('private phrase for test', salt, digest), true);
  assert.equal(await verifyPassphrase('wrong phrase for test', salt, digest), false);
  assert.equal(await verifyPassphrase(undefined, salt, digest), false);
  assert.equal(await verifyPassphrase('private phrase for test', 'bad-salt', digest), false);
  assert.equal(await verifyPassphrase('private phrase for test', salt, 'bad-hash'), false);
});
