import { getBackend } from './backend-client.js';

const apiUrl = (import.meta.env.VITE_ECHOZINE_MEDIA_API_URL || '').replace(/\/$/, '');

function requireMediaApi() {
  if (!apiUrl) throw new Error('Media storage is not connected in this environment yet.');
  return apiUrl;
}

async function sessionToken() {
  const backend = getBackend();
  const { data, error } = await backend.auth.getSession();
  if (error || !data.session?.access_token) throw new Error('Sign in again before uploading story media.');
  return data.session.access_token;
}

async function optionalSessionToken() {
  try { return await sessionToken(); } catch { return null; }
}

export function isMediaAssetId(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function dataUrlToBlob(dataUrl) {
  const match = /^data:([^;,]+)(?:;[^,]*)*;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!match) throw new Error('This media file could not be prepared for upload.');
  const bytes = Uint8Array.from(atob(match[2]), char => char.charCodeAt(0));
  return new Blob([bytes], { type: match[1] });
}

export async function uploadMedia(dataUrl) {
  const base = requireMediaApi();
  const blob = dataUrlToBlob(dataUrl);
  const token = await sessionToken();
  const response = await fetch(`${base}/uploads`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ contentType: blob.type, sizeBytes: blob.size }),
  });
  if (!response.ok) throw new Error('Could not prepare this media upload. Please try again.');
  const { id, upload } = await response.json();
  const form = new FormData();
  for (const [key, value] of Object.entries(upload.fields)) form.append(key, value);
  form.append('file', blob);
  const uploaded = await fetch(upload.url, { method: 'POST', body: form });
  if (!uploaded.ok) {
    await deleteMedia(id).catch(() => {});
    throw new Error('Media upload failed. Check your connection and try again.');
  }
  return id;
}

export async function getMediaUrl(id, shareSession = null) {
  if (!isMediaAssetId(id)) return id;
  const base = requireMediaApi();
  let token = null;
  try {
    const backend = getBackend();
    const { data } = await backend.auth.getSession();
    token = data.session?.access_token || null;
  } catch { /* Public stories need no reader session. */ }
  const headers = shareSession
    ? { authorization: `Share ${shareSession}`, ...(token ? { 'x-echozine-viewer': `Bearer ${token}` } : {}) }
    : (token ? { authorization: `Bearer ${token}` } : {});
  const response = await fetch(`${base}/media/${encodeURIComponent(id)}`, { headers });
  if (!response.ok) throw new Error('This story media is unavailable.');
  return (await response.json()).url;
}

export async function createPrivateShare({ storyId, expiresInHours, openLimit, passphrase, inviteeEmail }) {
  const base = requireMediaApi();
  const token = await sessionToken();
  const response = await fetch(`${base}/shares`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ storyId, expiresInHours, openLimit, ...(passphrase ? { passphrase } : {}), ...(inviteeEmail ? { inviteeEmail } : {}) }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Could not create the private link.');
  return result;
}

export async function revokePrivateShare(id) {
  const base = requireMediaApi();
  const token = await sessionToken();
  const response = await fetch(`${base}/shares/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error('Could not revoke this private link.');
}

export async function listPrivateShares(storyId) {
  const token = await sessionToken();
  const response = await fetch(`${requireMediaApi()}/shares?storyId=${encodeURIComponent(storyId)}`, { headers: { authorization: `Bearer ${token}` } });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Could not load private links.');
  return result.shares || [];
}

export async function unlockPrivateShare(token, passphrase) {
  const viewerToken = await optionalSessionToken();
  const response = await fetch(`${requireMediaApi()}/shares/unlock`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...(viewerToken ? { authorization: `Bearer ${viewerToken}` } : {}) }, body: JSON.stringify({ token, passphrase }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Could not unlock this story.');
  return result;
}

export async function getPrivateSharedStory(sessionToken) {
  const viewerToken = await optionalSessionToken();
  const response = await fetch(`${requireMediaApi()}/shares/content`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...(viewerToken ? { 'x-echozine-viewer': `Bearer ${viewerToken}` } : {}) }, body: JSON.stringify({ sessionToken }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'This private story is unavailable.');
  return result.story;
}

export async function deleteMedia(id) {
  if (!isMediaAssetId(id)) return;
  const base = requireMediaApi();
  const token = await sessionToken();
  const response = await fetch(`${base}/media/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error('Could not remove a story media file. Please try again.');
}

export async function deleteStoryWithMedia(storyId) {
  if (!isMediaAssetId(storyId)) throw new Error('This story could not be identified for deletion.');
  const base = requireMediaApi();
  const token = await sessionToken();
  const response = await fetch(`${base}/stories/${encodeURIComponent(storyId)}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    let message = 'Could not delete the story and its media. Please try again.';
    try { message = (await response.json()).error || message; } catch { /* Keep the fallback. */ }
    throw new Error(message);
  }
}

export async function deleteAccount(password) {
  const base = requireMediaApi();
  const backend = getBackend();
  const { data, error } = await backend.auth.getSession();
  if (error || !data?.session) throw new Error('Sign in again before requesting account deletion.');
  const response = await fetch(`${base}/account`, {
    method: 'DELETE',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session.access_token}` },
    body: JSON.stringify({ password }),
  });
  let result = {};
  try { result = await response.json(); } catch { /* Keep the fallback below. */ }
  if (!response.ok || !result.deleted) throw new Error(result.error || 'Could not delete your account. Try again.');
  return { deleted: true, mediaCleanupComplete: result.mediaCleanupComplete === true };
}

export async function notifyModeration(reportId) {
  const base = requireMediaApi();
  const token = await sessionToken();
  const response = await fetch(`${base}/reports/notify`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ reportId }),
  });
  if (!response.ok) throw new Error('The report was saved, but an email alert could not be sent.');
}
