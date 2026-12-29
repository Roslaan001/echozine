import { randomUUID } from 'node:crypto';
import { DeleteObjectCommand, DeleteObjectsCommand, GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';

const s3 = new S3Client({});
const bucket = process.env.MEDIA_BUCKET;
const backendUrl = process.env.BACKEND_URL.replace(/\/$/, '');
const publishableKey = process.env.PUBLISHABLE_KEY;
const maxSizeBytes = 10 * 1024 * 1024;
const contentTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'audio/webm', 'audio/mp4', 'audio/ogg']);

function reply(statusCode, body) {
  return { statusCode, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify(body) };
}

function bearer(event) {
  const value = event.headers?.authorization || event.headers?.Authorization || '';
  return value.startsWith('Bearer ') ? value.slice(7) : null;
}

function subject(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    return typeof payload.sub === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(payload.sub) ? payload.sub : null;
  } catch { return null; }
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

export async function handler(event) {
  const route = event.routeKey;
  try {
    if (route === 'DELETE /account') {
      const token = bearer(event);
      const ownerId = token ? subject(token) : null;
      if (!token || !ownerId) return reply(401, { error: 'Sign in is required.' });
      let input;
      try { input = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'Invalid request.' }); }
      if (typeof input.password !== 'string' || input.password.length < 1 || input.password.length > 128) {
        return reply(400, { error: 'Enter your current password to confirm account deletion.' });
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

      const deleted = await fetch(`${backendUrl}/auth/delete-user`, {
        method: 'POST',
        headers: {
          apikey: publishableKey,
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ password: input.password }),
      });
      if (!deleted.ok) {
        let errorCode = '';
        try { errorCode = (await deleted.json()).code || ''; } catch { /* Keep a safe fallback. */ }
        const message = errorCode === 'INVALID_PASSWORD'
          ? 'That password did not match. Your account is still active.'
          : 'Account deletion is unavailable right now. Your account is still active.';
        return reply(errorCode === 'INVALID_PASSWORD' ? 401 : 503, { error: message });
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
