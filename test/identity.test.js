import test from 'node:test';
import assert from 'node:assert/strict';
import { signedInUserIdMatches } from '../infra/media-api/src/identity.mjs';

test('account deletion requires the password-authenticated user to match the token subject', () => {
  assert.equal(signedInUserIdMatches({ user: { id: 'user-a' } }, 'user-a'), true);
  assert.equal(signedInUserIdMatches({ user: { id: 'user-a' } }, 'user-b'), false);
  assert.equal(signedInUserIdMatches({ user: { id: 'user-a' } }, ''), false);
  assert.equal(signedInUserIdMatches({}, 'user-a'), false);
  assert.equal(signedInUserIdMatches(null, 'user-a'), false);
});
