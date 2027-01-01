import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const protectedShares = await readFile(new URL('../migrations/20261230020000_add_protected_story_shares.sql', import.meta.url), 'utf8');
const invites = await readFile(new URL('../migrations/20261231000000_add_story_invites_and_narration_transcripts.sql', import.meta.url), 'utf8');

test('share and session tables deny browser roles and expose functions only to service role', () => {
  assert.match(protectedShares, /alter table public\.story_shares enable row level security/i);
  assert.match(protectedShares, /alter table public\.story_share_sessions enable row level security/i);
  assert.match(protectedShares, /revoke all on public\.story_shares from anon, authenticated/i);
  assert.match(protectedShares, /revoke all on public\.story_share_sessions from anon, authenticated/i);
  assert.match(protectedShares, /grant execute on function public\.claim_story_share\([^;]+\) to service_role/i);
  assert.match(protectedShares, /grant execute on function public\.record_story_share_failure\([^;]+\) to service_role/i);
});

test('share claims enforce expiry, revocation, lockout, and the open cap atomically', () => {
  assert.match(protectedShares, /and revoked_at is null[\s\S]*and expires_at > now\(\)[\s\S]*and \(locked_until is null or locked_until <= now\(\)\)[\s\S]*and opens_used < open_limit/i);
  assert.match(protectedShares, /locked_until = case when failed_attempts \+ 1 >= 5 then now\(\) \+ interval '5 minutes'/i);
});

test('invites are readable only for the verified matching email', () => {
  assert.match(invites, /alter table public\.story_share_invites enable row level security/i);
  assert.match(invites, /revoke all on public\.story_share_invites from anon, authenticated/i);
  assert.match(invites, /grant select on public\.story_share_invites to authenticated/i);
  assert.match(invites, /invitee_email = lower\(\(select auth\.email\(\)\)\)/i);
  assert.match(invites, /auth\.jwt\(\).{0,12}email_verified.{0,12}::boolean,\s*false/i);
});
