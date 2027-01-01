import { createHash, createHmac, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import { DeleteObjectCommand, DeleteObjectsCommand, GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { SignatureV4 } from '@smithy/signature-v4';
import { signedInUserIdMatches } from './identity.mjs';

const require = createRequire(import.meta.url);
const { defaultProvider } = require('@aws-sdk/credential-provider-node');

const s3 = new S3Client({});
const bucket = process.env.MEDIA_BUCKET;
const backendUrl = process.env.BACKEND_URL.replace(/\/$/, '');
const publishableKey = process.env.PUBLISHABLE_KEY;
const moderationTopicArn = process.env.MODERATION_TOPIC_ARN;
const region = process.env.AWS_REGION || 'us-east-2';
const credentials = defaultProvider();
const maxSizeBytes = 10 * 1024 * 1024;
const scrypt = promisify(scryptCallback);
const contentTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'audio/webm', 'audio/mp4', 'audio/ogg']);

function reply(statusCode, body) {
  return { statusCode, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify(body) };
}

function bearer(event) {
  const value = event.headers?.authorization || event.headers?.Authorization || '';
  return value.startsWith('Bearer ') ? value.slice(7) : null;
}

function tokenClaims(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    if (typeof payload.sub !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(payload.sub)) return null;
    return payload;
  } catch { return null; }
}

function subject(token) { return tokenClaims(token)?.sub || null; }
function shareBearer(event) {
  const value = event.headers?.authorization || event.headers?.Authorization || '';
  return value.startsWith('Share ') ? value.slice(6) : null;
}
function viewerBearer(event) {
  const value = event.headers?.['x-echozine-viewer'] || event.headers?.['X-EchoZine-Viewer'] || '';
  return value.startsWith('Bearer ') ? value.slice(7) : null;
}
function sha256(value) { return createHash('sha256').update(value).digest('hex'); }
async function passwordDigest(password, salt) { return Buffer.from(await scrypt(password, Buffer.from(salt, 'hex'), 32)).toString('hex'); }

class NodeHash {
  constructor(secret) {
    this.hash = secret ? createHmac('sha256', Buffer.from(secret)) : createHash('sha256');
  }
  update(data, encoding) { this.hash.update(data, encoding); }
  async digest() { return this.hash.digest(); }
}

async function signedAwsRequest(service, url, method, body, contentType) {
  const signer = new SignatureV4({ credentials, region, service, sha256: NodeHash, uriEscapePath: false });
  const signed = await signer.sign({
    method,
    protocol: url.protocol,
    hostname: url.hostname,
    path: url.pathname,
    query: Object.fromEntries(url.searchParams),
    headers: { host: url.host, ...(contentType ? { 'content-type': contentType } : {}) },
    ...(body ? { body } : {}),
  });
  const response = await fetch(url, { method, headers: signed.headers, ...(signed.body ? { body: signed.body } : {}) });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  return { response, data };
}

async function verifyPassword(email, password, currentUserId) {
  if (typeof email !== 'string' || !email) return false;
  const response = await fetch(`${backendUrl}/auth/sign-in/email`, {
    method: 'POST',
    headers: { apikey: publishableKey, 'content-type': 'application/json', origin: process.env.APP_ORIGIN },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) return false;
  let result;
  try { result = await response.json(); } catch { return false; }
  return signedInUserIdMatches(result, currentUserId);
}

async function dataApi(path, { method = 'GET', token, body, prefer, range } = {}) {
  const headers = { apikey: publishableKey, accept: 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  if (body) {
    headers['content-type'] = 'application/json';
    headers.prefer = 'return=representation';
  }
  if (prefer) headers.prefer = prefer;
  if (range) headers.range = range;
  const response = await fetch(`${backendUrl}/rest/${path}`, {
    method,
    headers,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
  return { response, data };
}

async function serviceDataApi(path, { method = 'GET', body } = {}) {
  const result = await signedAwsRequest('amplifygen3', new URL(`${backendUrl}/rest/${path}`), method,
    body ? JSON.stringify(body) : undefined, body ? 'application/json' : undefined);
  return { response: result.response, data: result.data };
}

async function validShareSession(sessionToken) {
  if (typeof sessionToken !== 'string' || sessionToken.length < 32 || sessionToken.length > 256) return null;
  const session = await serviceDataApi(`story_share_sessions?session_hash=eq.${sha256(sessionToken)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=share_id,expires_at&limit=1`);
  if (!session.response.ok || !Array.isArray(session.data) || !session.data[0]) return null;
  const share = await serviceDataApi(`story_shares?id=eq.${session.data[0].share_id}&revoked_at=is.null&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=id,story_id,opens_used,open_limit,invitee_email&limit=1`);
  return share.response.ok && Array.isArray(share.data) ? share.data[0] || null : null;
}

async function invitedViewerAllowed(token, share) {
  if (!share.invitee_email) return true;
  const identity = token ? tokenClaims(token) : null;
  if (!identity || identity.email_verified !== true || typeof identity.email !== 'string' || identity.email.toLowerCase() !== share.invitee_email) return false;
  const invite = await dataApi(`story_share_invites?share_id=eq.${encodeURIComponent(share.id)}&select=share_id&limit=1`, { token });
  return invite.response.ok && Array.isArray(invite.data) && invite.data.length === 1;
}

export async function handler(event) {
  const route = event.routeKey;
  try {
    if (route === 'DELETE /account') {
      const token = bearer(event);
      const identity = token ? tokenClaims(token) : null;
      const ownerId = identity?.sub || null;
      if (!token || !ownerId) return reply(401, { error: 'Sign in is required.' });
      let input;
      try { input = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'Invalid request.' }); }
      if (typeof input.password !== 'string' || input.password.length < 1 || input.password.length > 128) {
        return reply(400, { error: 'Enter your current password to confirm account deletion.' });
      }
      if (!await verifyPassword(identity.email, input.password, ownerId)) {
        return reply(401, { error: 'That password did not match. Your account is still active.' });
      }

      const assets = [];
      let offset = 0;
      while (true) {
        const found = await dataApi(
          `media_assets?owner_id=eq.${encodeURIComponent(ownerId)}&select=object_key&limit=1000`,
          { token, range: `${offset}-${offset + 999}` },
        );
        if (!found.response.ok || !Array.isArray(found.data)) return reply(500, { error: 'Could not prepare account data cleanup.' });
        assets.push(...found.data);
        if (found.data.length < 1000) break;
        offset += 1000;
      }

      const deletion = await signedAwsRequest(
        'amplifygen3',
        new URL(`${backendUrl}/auth/admin/remove-user`),
        'POST',
        JSON.stringify({ userId: ownerId }),
        'application/json',
      );
      if (!deletion.response.ok) {
        const status = deletion.response.status === 409 ? 409 : 503;
        return reply(status, { error: 'Account deletion is unavailable right now. Your account is still active.' });
      }

      let cleanupComplete = true;
      for (let start = 0; start < assets.length; start += 1000) {
        try {
          const result = await s3.send(new DeleteObjectsCommand({
            Bucket: bucket,
            Delete: { Objects: assets.slice(start, start + 1000).map(asset => ({ Key: asset.object_key })), Quiet: true },
          }));
          if (result.Errors?.length) cleanupComplete = false;
        } catch {
          cleanupComplete = false;
        }
      }
      if (!cleanupComplete) console.error('Account deleted but some media cleanup failed.');
      return reply(200, { deleted: true, mediaCleanupComplete: cleanupComplete });
    }

    if (route === 'POST /reports/notify') {
      const token = bearer(event);
      const reporterId = token ? subject(token) : null;
      if (!token || !reporterId) return reply(401, { error: 'Sign in is required.' });
      let input;
      try { input = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'Invalid request.' }); }
      if (typeof input.reportId !== 'string' || !/^[0-9a-f-]{36}$/i.test(input.reportId)) {
        return reply(400, { error: 'A valid report is required.' });
      }
      const found = await dataApi(
        `story_reports?id=eq.${encodeURIComponent(input.reportId)}&reporter_id=eq.${encodeURIComponent(reporterId)}&select=id,story_id,reason,created_at&limit=1`,
        { token },
      );
      if (!found.response.ok || !Array.isArray(found.data) || !found.data[0]) {
        return reply(404, { error: 'Report not found.' });
      }
      const report = found.data[0];
      const message = [
        'A reader submitted a story report in EchoZine.',
        `Reason: ${report.reason}`,
        `Story ID: ${report.story_id}`,
        `Submitted: ${report.created_at}`,
        'Open EchoZine and choose Settings to review the report.',
        'https://echozine.amplify.app/',
      ].join('\n');
      const form = new URLSearchParams({
        Action: 'Publish',
        Version: '2010-03-31',
        TopicArn: moderationTopicArn,
        Subject: 'New EchoZine story report',
        Message: message,
      }).toString();
      const alert = await signedAwsRequest(
        'sns',
        new URL(`https://sns.${region}.amazonaws.com/`),
        'POST',
        form,
        'application/x-www-form-urlencoded; charset=utf-8',
      );
      if (!alert.response.ok) return reply(503, { error: 'The report was saved, but the moderator email alert could not be sent.' });
      return reply(202, { notified: true });
    }

    if (route === 'GET /shares') {
      const token = bearer(event);
      const ownerId = token ? subject(token) : null;
      const storyId = event.queryStringParameters?.storyId;
      if (!ownerId) return reply(401, { error: 'Sign in to view private links.' });
      if (!storyId || !/^[0-9a-f-]{36}$/i.test(storyId)) return reply(400, { error: 'Choose a valid story.' });
      const storyResult = await dataApi(`stories?id=eq.${encodeURIComponent(storyId)}&owner_id=eq.${encodeURIComponent(ownerId)}&select=id&limit=1`, { token });
      if (!storyResult.response.ok || !storyResult.data?.[0]) return reply(404, { error: 'Story not found.' });
      const shares = await serviceDataApi(`story_shares?story_id=eq.${encodeURIComponent(storyId)}&owner_id=eq.${encodeURIComponent(ownerId)}&revoked_at=is.null&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=id,expires_at,open_limit,opens_used,passphrase_hash,invitee_email&order=created_at.desc`);
      if (!shares.response.ok || !Array.isArray(shares.data)) return reply(503, { error: 'Could not load private links.' });
      return reply(200, { shares: shares.data.map(({ id, expires_at, open_limit, opens_used, passphrase_hash, invitee_email }) => ({ id, expiresAt: expires_at, openLimit: open_limit, opensUsed: opens_used, hasPassphrase: Boolean(passphrase_hash), inviteeEmail: invitee_email })) });
    }

    if (route === 'POST /shares') {
      const token = bearer(event);
      const ownerId = token ? subject(token) : null;
      if (!ownerId) return reply(401, { error: 'Sign in to create a private link.' });
      let input;
      try { input = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'Invalid request.' }); }
      if (typeof input.storyId !== 'string' || !/^[0-9a-f-]{36}$/i.test(input.storyId)) return reply(400, { error: 'Choose a valid story.' });
      const ttlHours = Number(input.expiresInHours);
      const inviteeEmail = typeof input.inviteeEmail === 'string' && input.inviteeEmail.trim() ? input.inviteeEmail.trim().toLowerCase() : null;
      if (inviteeEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteeEmail)) return reply(400, { error: 'Enter a valid recipient email.' });
      const openLimit = inviteeEmail ? 1 : Number(input.openLimit);
      if (![1, 24, 168].includes(ttlHours) || (!inviteeEmail && ![2, 3].includes(openLimit))) return reply(400, { error: 'Choose an expiry of 1 hour, 1 day, or 7 days, and an open limit of 2 or 3.' });
      if (input.passphrase !== undefined && (typeof input.passphrase !== 'string' || input.passphrase.length < 6 || input.passphrase.length > 128)) return reply(400, { error: 'Passphrases must be 6 to 128 characters.' });
      const storyResult = await dataApi(`stories?id=eq.${encodeURIComponent(input.storyId)}&owner_id=eq.${encodeURIComponent(ownerId)}&select=id,is_public&limit=1`, { token });
      const story = Array.isArray(storyResult.data) ? storyResult.data[0] : null;
      if (!storyResult.response.ok || !story) return reply(404, { error: 'Story not found.' });
      if (story.is_public) return reply(409, { error: 'Make this story private before creating a limited-access link.' });
      const rawToken = randomBytes(32).toString('base64url');
      const passphraseSalt = input.passphrase ? randomBytes(16).toString('hex') : null;
      const passphraseHash = input.passphrase ? await passwordDigest(input.passphrase, passphraseSalt) : null;
      const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000).toISOString();
      const inserted = await serviceDataApi('story_shares?select=id,expires_at,open_limit,opens_used', { method: 'POST', body: {
        story_id: input.storyId, owner_id: ownerId, token_hash: sha256(rawToken), passphrase_salt: passphraseSalt,
        passphrase_hash: passphraseHash, invitee_email: inviteeEmail, open_limit: openLimit, expires_at: expiresAt,
      } });
      if (!inserted.response.ok) return reply(503, { error: 'Could not create the private link. Try again.' });
      const created = await serviceDataApi(`story_shares?token_hash=eq.${sha256(rawToken)}&select=id&limit=1`);
      if (!created.response.ok || !created.data?.[0]) return reply(503, { error: 'The link was created but could not be confirmed. Check your active links before retrying.' });
      if (inviteeEmail) {
        const invited = await serviceDataApi('story_share_invites', { method: 'POST', body: { share_id: created.data[0].id, invitee_email: inviteeEmail } });
        if (!invited.response.ok) {
          await serviceDataApi(`story_shares?id=eq.${created.data[0].id}`, { method: 'DELETE' });
          return reply(503, { error: 'Could not lock the link to the invited email. No invite was created.' });
        }
      }
      return reply(201, { id: created.data[0].id, token: rawToken, expiresAt, openLimit, opensUsed: 0, inviteeEmail });
    }

    if (route === 'DELETE /shares/{id}') {
      const token = bearer(event);
      const ownerId = token ? subject(token) : null;
      const id = event.pathParameters?.id;
      if (!ownerId) return reply(401, { error: 'Sign in to revoke this link.' });
      if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return reply(404, { error: 'Link not found.' });
      const share = await serviceDataApi(`story_shares?id=eq.${encodeURIComponent(id)}&owner_id=eq.${encodeURIComponent(ownerId)}&select=story_id&limit=1`);
      const storyId = Array.isArray(share.data) ? share.data[0]?.story_id : null;
      if (!share.response.ok || !storyId) return reply(404, { error: 'Link not found.' });
      const verifiedOwner = await dataApi(`stories?id=eq.${encodeURIComponent(storyId)}&owner_id=eq.${encodeURIComponent(ownerId)}&select=id&limit=1`, { token });
      if (!verifiedOwner.response.ok || !verifiedOwner.data?.[0]) return reply(401, { error: 'Sign in again to revoke this link.' });
      const result = await serviceDataApi(`story_shares?id=eq.${encodeURIComponent(id)}&owner_id=eq.${encodeURIComponent(ownerId)}&revoked_at=is.null`, {
        method: 'PATCH', body: { revoked_at: new Date().toISOString() },
      });
      return result.response.ok ? reply(200, { revoked: true }) : reply(404, { error: 'Link not found.' });
    }

    if (route === 'POST /shares/unlock') {
      let input;
      try { input = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'Invalid request.' }); }
      if (typeof input.token !== 'string' || input.token.length < 40 || input.token.length > 128 || (input.passphrase !== undefined && (typeof input.passphrase !== 'string' || input.passphrase.length > 128))) return reply(400, { error: 'Enter a valid private link and passphrase.' });
      const tokenHash = sha256(input.token);
      const found = await serviceDataApi(`story_shares?token_hash=eq.${tokenHash}&revoked_at=is.null&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=id,passphrase_salt,passphrase_hash,locked_until,opens_used,open_limit,expires_at,invitee_email&limit=1`);
      const share = Array.isArray(found.data) ? found.data[0] : null;
      if (!found.response.ok || !share) return reply(404, { error: 'This private link has expired, been revoked, or reached its open limit.' });
      if (share.invitee_email && !await invitedViewerAllowed(bearer(event), share)) return reply(403, { error: 'Sign in with the verified email address this private link was sent to.' });
      if (share.locked_until && new Date(share.locked_until) > new Date()) return reply(429, { error: 'Too many incorrect passphrases. Try again in five minutes.' });
      if (share.passphrase_hash) {
        const candidate = typeof input.passphrase === 'string' ? await passwordDigest(input.passphrase, share.passphrase_salt) : '';
        const matches = candidate.length === share.passphrase_hash.length && timingSafeEqual(Buffer.from(candidate), Buffer.from(share.passphrase_hash));
        if (!matches) {
          await serviceDataApi('rpc/record_story_share_failure', { method: 'POST', body: { p_share_id: share.id, p_token_hash: tokenHash } });
          return reply(401, { error: 'That passphrase did not unlock this story.' });
        }
      }
      const sessionToken = randomBytes(32).toString('base64url');
      const expiresAt = new Date(Math.min(Date.now() + 30 * 60 * 1000, Date.parse(share.expires_at))).toISOString();
      const claimed = await serviceDataApi('rpc/claim_story_share', { method: 'POST', body: {
        p_share_id: share.id, p_token_hash: tokenHash, p_session_hash: sha256(sessionToken), p_session_expires_at: expiresAt,
      } });
      if (!claimed.response.ok || claimed.data !== true) return reply(410, { error: 'This private link has expired, been revoked, or reached its open limit.' });
      return reply(200, { sessionToken, expiresAt, remainingOpens: Math.max(0, share.open_limit - share.opens_used - 1) });
    }

    if (route === 'POST /shares/content') {
      let input;
      try { input = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'Invalid request.' }); }
      const share = await validShareSession(input.sessionToken);
      if (!share) return reply(401, { error: 'This private viewing session has expired. Unlock the link again.' });
      if (!await invitedViewerAllowed(viewerBearer(event), share)) return reply(403, { error: 'Sign in with the verified invited email to view this story.' });
      const storyResult = await serviceDataApi(`stories?id=eq.${share.story_id}&is_public=eq.false&select=id,owner_id,author_name,title,context,story_text,scenes,media,narration_audio,narration_transcript,is_public&limit=1`);
      const story = Array.isArray(storyResult.data) ? storyResult.data[0] : null;
      return story ? reply(200, { story }) : reply(404, { error: 'This private story is no longer available.' });
    }

    if (route === 'POST /uploads') {
      const token = bearer(event);
      if (!token || !subject(token)) return reply(401, { error: 'Sign in is required.' });
      let input;
      try { input = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'Invalid request.' }); }
      if (!contentTypes.has(input.contentType) || !Number.isInteger(input.sizeBytes) || input.sizeBytes < 1 || input.sizeBytes > maxSizeBytes) {
        return reply(400, { error: 'Unsupported media type or file size.' });
      }
      const id = randomUUID();
      const objectKey = `media/${subject(token)}/${id}`;
      const inserted = await dataApi('media_assets?select=id', {
        method: 'POST', token,
        body: { id, object_key: objectKey, content_type: input.contentType, size_bytes: input.sizeBytes },
      });
      if (!inserted.response.ok || !Array.isArray(inserted.data) || !inserted.data[0]) {
        return reply(inserted.response.status === 401 ? 401 : 403, { error: 'The upload could not be authorized.' });
      }
      const upload = await createPresignedPost(s3, {
        Bucket: bucket,
        Key: objectKey,
        Expires: 600,
        Fields: { 'Content-Type': input.contentType },
        Conditions: [
          ['content-length-range', 1, maxSizeBytes],
          ['eq', '$Content-Type', input.contentType],
        ],
      });
      return reply(201, { id, upload });
    }

    if (route === 'DELETE /stories/{id}') {
      const token = bearer(event);
      const ownerId = token ? subject(token) : null;
      const storyId = event.pathParameters?.id;
      if (!token || !ownerId) return reply(401, { error: 'Sign in is required.' });
      if (!storyId || !/^[0-9a-f-]{36}$/i.test(storyId)) return reply(404, { error: 'Story not found.' });

      const storyResult = await dataApi(`stories?id=eq.${encodeURIComponent(storyId)}&select=id,owner_id,media,narration_audio&limit=1`, { token });
      const story = Array.isArray(storyResult.data) ? storyResult.data[0] : null;
      if (!storyResult.response.ok || !story) return reply(404, { error: 'Story not found.' });
      if (story.owner_id !== ownerId) return reply(403, { error: 'Only the story owner can delete it.' });

      const privatized = await dataApi(`stories?id=eq.${encodeURIComponent(storyId)}&select=id`, {
        method: 'PATCH', token, body: { is_public: false },
      });
      if (!privatized.response.ok || !Array.isArray(privatized.data) || !privatized.data[0]) {
        return reply(500, { error: 'Could not make the story private before cleanup.' });
      }

      const mediaIds = new Set([
        ...(Array.isArray(story.media) ? story.media : []),
        story.narration_audio,
      ].filter(value => typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value)));

      let offset = 0;
      while (true) {
        const replies = await dataApi(
          `story_replies?story_id=eq.${encodeURIComponent(storyId)}&select=audio_data&limit=1000`,
          { token, range: `${offset}-${offset + 999}` },
        );
        if (!replies.response.ok || !Array.isArray(replies.data)) return reply(500, { error: 'Could not list scene media for cleanup.' });
        for (const row of replies.data) {
          if (typeof row.audio_data === 'string' && /^[0-9a-f-]{36}$/i.test(row.audio_data)) mediaIds.add(row.audio_data);
        }
        if (replies.data.length < 1000) break;
        offset += 1000;
      }

      const ids = [...mediaIds];
      const assets = [];
      for (let start = 0; start < ids.length; start += 100) {
        const batch = ids.slice(start, start + 100);
        const found = await dataApi(`media_assets?id=in.(${batch.join(',')})&select=id,object_key`, { token });
        if (!found.response.ok || !Array.isArray(found.data)) return reply(500, { error: 'Could not load media cleanup records.' });
        assets.push(...found.data);
      }

      for (let start = 0; start < assets.length; start += 10) {
        await Promise.all(assets.slice(start, start + 10).map(asset =>
          s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: asset.object_key })),
        ));
      }
      for (let start = 0; start < assets.length; start += 100) {
        const batch = assets.slice(start, start + 100).map(asset => asset.id);
        const deletedAssets = await dataApi(`media_assets?id=in.(${batch.join(',')})`, {
          method: 'DELETE', token, prefer: 'return=representation',
        });
        if (!deletedAssets.response.ok || !Array.isArray(deletedAssets.data) || deletedAssets.data.length !== batch.length) {
          return reply(500, { error: 'Media objects were removed; retry story deletion to finish cleanup.' });
        }
      }

      const deletedStory = await dataApi(`stories?id=eq.${encodeURIComponent(storyId)}`, {
        method: 'DELETE', token, prefer: 'return=representation',
      });
      if (!deletedStory.response.ok || !Array.isArray(deletedStory.data) || !deletedStory.data[0]) {
        return reply(500, { error: 'Media cleanup finished, but the story could not be deleted. Retry deletion.' });
      }
      return reply(200, { deleted: true, mediaCount: assets.length });
    }

    const id = event.pathParameters?.id;
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return reply(404, { error: 'Media not found.' });

    if (route === 'GET /media/{id}') {
      const sharedToken = shareBearer(event);
      if (sharedToken) {
        const share = await validShareSession(sharedToken);
        if (!share) return reply(401, { error: 'This private viewing session has expired.' });
        if (!await invitedViewerAllowed(viewerBearer(event), share)) return reply(403, { error: 'Sign in with the verified invited email to view this media.' });
        const asset = await serviceDataApi(`media_assets?id=eq.${encodeURIComponent(id)}&select=object_key&limit=1`);
        if (!asset.response.ok || !Array.isArray(asset.data) || !asset.data[0]) return reply(404, { error: 'Media not found.' });
        const storyResult = await serviceDataApi(`stories?id=eq.${share.story_id}&is_public=eq.false&select=media,narration_audio,scenes&limit=1`);
        const story = Array.isArray(storyResult.data) ? storyResult.data[0] : null;
        const ids = [...(story?.media || []), story?.narration_audio, ...(story?.scenes || []).map(scene => scene.audio_data)].filter(Boolean);
        const ownedMedia = await serviceDataApi(`media_assets?id=eq.${encodeURIComponent(id)}&select=id&limit=1`);
        if (!story || !ids.includes(id) || !ownedMedia.response.ok || !ownedMedia.data?.[0]) return reply(403, { error: 'This media is outside the shared story.' });
        const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: asset.data[0].object_key }), { expiresIn: 60 });
        return reply(200, { url });
      }
      const token = bearer(event);
      const result = await dataApi(`media_assets?id=eq.${encodeURIComponent(id)}&select=object_key&limit=1`, { token });
      if (!result.response.ok || !Array.isArray(result.data) || !result.data[0]) return reply(404, { error: 'Media not found.' });
      const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: result.data[0].object_key }), { expiresIn: 600 });
      return reply(200, { url });
    }

    if (route === 'DELETE /media/{id}') {
      const token = bearer(event);
      const ownerId = token ? subject(token) : null;
      if (!token || !ownerId) return reply(401, { error: 'Sign in is required.' });
      const asset = await dataApi(`media_assets?id=eq.${encodeURIComponent(id)}&select=owner_id,object_key&limit=1`, { token });
      if (!asset.response.ok || !Array.isArray(asset.data) || !asset.data[0]) return reply(404, { error: 'Media not found.' });
      if (asset.data[0].owner_id !== ownerId) return reply(403, { error: 'Media could not be removed.' });
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: asset.data[0].object_key }));
      const deleted = await dataApi(`media_assets?id=eq.${encodeURIComponent(id)}&select=object_key`, {
        method: 'DELETE', token, prefer: 'return=representation',
      });
      if (!deleted.response.ok || !Array.isArray(deleted.data) || !deleted.data[0]) return reply(500, { error: 'Media cleanup is still pending.' });
      return reply(200, { deleted: true });
    }
    return reply(404, { error: 'Route not found.' });
  } catch (error) {
    console.error('Media API request failed', { route, errorName: error?.name });
    return reply(500, { error: 'Media service is temporarily unavailable.' });
  }
}
