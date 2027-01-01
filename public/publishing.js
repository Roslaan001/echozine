import { getBackend } from './backend-client.js';
import { createPrivateShare, deleteAccount as removeAccount, deleteMedia, deleteStoryWithMedia, getMediaUrl, getPrivateSharedStory, isMediaAssetId, listPrivateShares, notifyModeration, revokePrivateShare, unlockPrivateShare, uploadMedia } from './media.js';

const $ = id => document.getElementById(id);
let signUpMode = false;
let currentUser = null;
let isModerator = false;
let moderationRefreshTimer = null;
let loadedStory = null;
let activeShareSession = null;
let shareTargetStoryId = null;
let activeCreatedShareId = null;

async function refreshPrivateShares() {
  const list = $('privateShareActiveList');
  if (!shareTargetStoryId) return;
  list.replaceChildren();
  try {
    const shares = await listPrivateShares(shareTargetStoryId);
    $('privateShareActive').classList.toggle('hidden', !shares.length);
    for (const share of shares) {
      const item = document.createElement('li');
      const details = document.createElement('div');
      const heading = document.createElement('strong');
      heading.textContent = `${share.openLimit - share.opensUsed} of ${share.openLimit} opens left`;
      const expiry = document.createElement('span');
      expiry.textContent = `${share.inviteeEmail ? `Invited to ${share.inviteeEmail} · ` : ''}Expires ${new Date(share.expiresAt).toLocaleString()}${share.hasPassphrase ? ' · passphrase protected' : ''}`;
      details.append(heading, expiry);
      const revoke = document.createElement('button');
      revoke.type = 'button'; revoke.className = 'danger-btn'; revoke.textContent = 'Revoke';
      revoke.addEventListener('click', async () => {
        revoke.disabled = true;
        try { await revokePrivateShare(share.id); await refreshPrivateShares(); $('privateShareStatus').textContent = 'Private link revoked.'; }
        catch (error) { $('privateShareStatus').textContent = error.message; revoke.disabled = false; }
      });
      item.append(details, revoke); list.append(item);
    }
  } catch (error) {
    $('privateShareActive').classList.remove('hidden');
    $('privateShareStatus').textContent = error.message || 'Could not load active links.';
  }
}
let authPanelMode = 'signin';
let ambientSoundByDefault = localStorage.getItem('echozine.ambientSoundByDefault') !== 'off';
let verificationResendAllowedAt = 0;
let verificationResendTimer = null;

function setMessage(message, tone = 'info') {
  const node = $('publishStatus');
  node.textContent = message;
  node.dataset.tone = tone;
}

function showUnavailableStory(message) {
  $('emptyReaderMessage').textContent = message;
  $('coverOverlay').classList.add('hidden');
  $('coverOverlay').classList.remove('account-open');
  $('coverAuthPanel').classList.add('hidden');
}

function setAuthMessage(message, tone = 'info') {
  const node = $('authStatus');
  node.textContent = message;
  node.dataset.tone = tone;
}

function setReportMessage(message, tone = 'info') {
  const node = $('storyReportStatus');
  node.textContent = message;
  node.dataset.tone = tone;
}

function clientOrMessage() {
  try { return getBackend(); }
  catch (error) { setMessage(error.message, 'error'); return null; }
}

function renderAuth() {
  const signedIn = Boolean(currentUser);
  $('authName').classList.toggle('hidden', !signUpMode);
  $('authNameLabel').classList.toggle('hidden', !signUpMode);
  $('authName').required = signUpMode;
  $('authSubmit').textContent = signUpMode ? 'Create account' : 'Sign in';
  $('authPassword').minLength = 9;
  $('authPassword').autocomplete = signUpMode ? 'new-password' : 'current-password';
  $('authPassword').placeholder = 'At least 9 characters';
  $('authSignInMode').classList.toggle('active', !signUpMode);
  $('authSignInMode').setAttribute('aria-pressed', String(!signUpMode));
  $('authCreateMode').classList.toggle('active', signUpMode);
  $('authCreateMode').setAttribute('aria-pressed', String(signUpMode));
  $('authModeHelp').textContent = signUpMode
    ? 'New to EchoZine? Create an account to save stories and lasting scene replies.'
    : 'Already have an account? Sign in to save a story or reply.';
  $('btnForgotPassword').classList.toggle('hidden', signUpMode);
  $('authForm').classList.toggle('hidden', signedIn || authPanelMode !== 'signin');
  $('resetRequestForm').classList.toggle('hidden', signedIn || authPanelMode !== 'request-reset');
  $('resetPasswordForm').classList.toggle('hidden', authPanelMode !== 'reset-password');
  $('verifyEmailPanel').classList.toggle('hidden', signedIn || authPanelMode !== 'verify-email');
  $('publishAuthPrompt').classList.toggle('hidden', signedIn);
  $('btnStudioAccount').classList.toggle('hidden', signedIn);
  $('authorNameLabel').classList.toggle('hidden', !signedIn);
  $('authorName').classList.toggle('hidden', !signedIn);
  $('btnAccount').classList.toggle('hidden', signedIn);
  $('btnUserSettings').classList.toggle('hidden', !signedIn);
  $('btnOpenAccount').textContent = signedIn ? 'Settings' : 'Sign in or create an account';
  const profileNameInput = $('profileNameInput');
  if (profileNameInput && !$('userSettingsDialog').open) profileNameInput.value = currentUser?.name || '';
  $('settingsCurrentEmail').textContent = currentUser?.email || (signedIn ? 'Unavailable' : '');
  $('ambientSoundPreference').checked = ambientSoundByDefault;
  $('moderationSection').classList.toggle('hidden', !signedIn || !isModerator);
  if (!signedIn) {
    $('moderationBadge').classList.add('hidden');
    $('moderationBadge').textContent = '0';
    if (moderationRefreshTimer) clearInterval(moderationRefreshTimer);
    moderationRefreshTimer = null;
  }
}

async function refreshModeratorAccess() {
  isModerator = false;
  const userId = currentUser?.id;
  if (!userId) {
    $('moderationSection').classList.add('hidden');
    return;
  }
  try {
    const { data, error } = await getBackend().from('platform_moderators')
      .select('user_id').eq('user_id', userId).maybeSingle();
    if (error) throw error;
    isModerator = Boolean(data?.user_id && currentUser?.id === userId);
  } catch {
    isModerator = false;
  }
  renderAuth();
  if (isModerator) {
    void loadModerationQueue();
    if (!moderationRefreshTimer) {
      moderationRefreshTimer = setInterval(() => {
        if (currentUser && isModerator) void loadModerationQueue();
      }, 60_000);
    }
  }
}

async function loadModerationQueue() {
  if (!isModerator) return;
  const list = $('moderationQueue');
  list.replaceChildren();
  $('moderationStatus').textContent = 'Loading open reports…';
  const { data, error } = await getBackend().from('story_reports')
    .select('id,story_id,reason,details,created_at,status')
    .eq('status', 'open').order('created_at', { ascending: true });
  if (error) {
    $('moderationStatus').textContent = 'Reports could not be loaded. Try again shortly.';
    return;
  }
  const badge = $('moderationBadge');
  const openCount = data?.length || 0;
  badge.textContent = String(openCount);
  badge.classList.toggle('hidden', openCount === 0);
  $('btnUserSettings').setAttribute('aria-label', openCount
    ? `Settings, ${openCount} open story report${openCount === 1 ? '' : 's'}`
    : 'Settings');
  $('moderationStatus').textContent = data?.length ? `${data.length} open report${data.length === 1 ? '' : 's'}` : 'No open reports.';
  for (const report of data || []) {
    const item = document.createElement('li');
    item.className = 'moderation-item';
    const heading = document.createElement('strong');
    heading.textContent = `${report.reason[0].toUpperCase()}${report.reason.slice(1)} · ${new Date(report.created_at).toLocaleString()}`;
    const details = document.createElement('p');
    details.textContent = report.details || 'No additional details.';
    const story = document.createElement('p');
    story.textContent = `Story ${report.story_id}`;
    const actions = document.createElement('div');
    actions.className = 'moderation-actions';
    const reviewButton = document.createElement('button');
    reviewButton.type = 'button';
    reviewButton.className = 'ghost-btn';
    reviewButton.textContent = 'Mark reviewed';
    reviewButton.addEventListener('click', () => void updateModerationReport(report, 'reviewed'));
    const hideButton = document.createElement('button');
    hideButton.type = 'button';
    hideButton.className = 'danger-btn';
    hideButton.textContent = 'Make story private';
    hideButton.addEventListener('click', () => void updateModerationReport(report, 'actioned'));
    actions.append(reviewButton, hideButton);
    item.append(heading, details, story, actions);
    list.append(item);
  }
}

async function updateModerationReport(report, status) {
  const backend = getBackend();
  if (status === 'actioned') {
    const { error } = await backend.from('stories').update({ is_public: false }).eq('id', report.story_id);
    if (error) {
      $('moderationStatus').textContent = 'The story could not be made private. Try again.';
      return;
    }
  }
  const { error } = await backend.from('story_reports').update({
    status,
    reviewed_at: new Date().toISOString(),
    reviewed_by: currentUser.id,
  }).eq('id', report.id);
  if (error) {
    $('moderationStatus').textContent = 'The story action succeeded, but the report status could not be saved.';
    return;
  }
  await loadModerationQueue();
}

function updateVerificationResendButton() {
  const seconds = Math.max(0, Math.ceil((verificationResendAllowedAt - Date.now()) / 1000));
  const button = $('btnResendVerification');
  button.disabled = seconds > 0;
  button.textContent = seconds > 0 ? `Resend link in ${seconds}s` : 'Resend verification link';
}

function renderStoryOwnerActions() {
  const actions = $('storyOwnerActions');
  const isOwner = Boolean(currentUser?.id && loadedStory?.owner_id === currentUser.id);
  actions.classList.toggle('hidden', !isOwner);
  $('storyReportsPanel').classList.toggle('hidden', !isOwner);
  $('btnReportStory').classList.toggle('hidden', !loadedStory?.is_public || isOwner);
  if (isOwner) {
    $('toggleStoryVisibility').textContent = loadedStory.is_public ? 'Make story private' : 'Publish story';
    void loadStoryReports();
  } else {
    $('storyReportPanel').classList.add('hidden');
  }
}

async function loadStoryReports() {
  const list = $('storyReportsList');
  list.replaceChildren();
  $('storyReportsEmpty').classList.remove('hidden');
  const backend = clientOrMessage();
  if (!backend || !loadedStory?.id) return;
  const { data, error } = await backend.from('story_reports')
    .select('id,reason,details,created_at,status')
    .eq('story_id', loadedStory.id)
    .order('created_at', { ascending: false });
  if (error) {
    $('storyReportsEmpty').textContent = 'Reports could not be loaded right now.';
    return;
  }
  $('storyReportsEmpty').classList.toggle('hidden', Boolean(data?.length));
  for (const report of data || []) {
    const item = document.createElement('li');
    const heading = document.createElement('strong');
    heading.textContent = `${report.reason[0].toUpperCase()}${report.reason.slice(1)} · ${report.status} · ${new Date(report.created_at).toLocaleDateString()}`;
    const details = document.createElement('p');
    details.textContent = report.details || 'No additional details.';
    item.append(heading, details);
    list.append(item);
  }
}

async function toPublicStory(row, mediaResolver = getMediaUrl) {
  const scenes = Array.isArray(row.scenes) ? row.scenes : [];
  const media = Array.isArray(row.media) ? row.media : [];
  const moods = [
    'linear-gradient(135deg, #182b42, #405c73 55%, #15151d)',
    'linear-gradient(135deg, #36251e, #8c6548 55%, #241a20)',
    'linear-gradient(135deg, #101c2f, #294a5b 55%, #111521)',
  ];
  const beats = await Promise.all(scenes.map(async (scene, index) => {
    const imageUrl = media[index] ? await mediaResolver(media[index]) : null;
    return {
      id: `${row.id}-${index}`,
      chapter: `Scene ${index + 1} / ${scenes.length}`,
      time: `00:${String(index * 12).padStart(2, '0')}`,
      title: scene.title || `Scene ${index + 1}`,
      ambient: scene.ambient || 'Soft Rain',
      mood: scene.mood || 'rain',
      quote: scene.quote || '',
      body: scene.body || '',
      imageData: imageUrl,
      imageAssetId: isMediaAssetId(media[index]) ? media[index] : null,
      bg: imageUrl ? `url("${imageUrl}")` : moods[index % moods.length],
      fallbackBg: moods[index % moods.length],
      pins: [],
    };
  }));
  return {
    id: row.id,
    slug: `/story/${row.id}`,
    title: row.title,
    place: row.context || '',
    byline: `${row.author_name || 'EchoZine creator'} · published story`,
    narrationUrl: row.narration_audio ? await mediaResolver(row.narration_audio) : null,
    narrationAssetId: isMediaAssetId(row.narration_audio) ? row.narration_audio : null,
    narrationTranscript: row.narration_transcript || '',
    beats,
  };
}

async function loadReplies(storyId, story) {
  const backend = clientOrMessage();
  if (!backend) return;
  const { data, error } = await backend.from('story_replies')
    .select('id,author_name,scene_index,note,x,y,audio_data')
    .eq('story_id', storyId)
    .order('created_at', { ascending: true });
  if (error) { setMessage('The story loaded, but its scene replies could not be loaded.', 'error'); return; }
  for (const reply of data || []) {
    const beat = story.beats[reply.scene_index];
    if (!beat) continue;
    beat.pins.push({
      id: reply.id,
      author: reply.author_name,
      note: reply.note,
      x: reply.x,
      y: reply.y,
      audioUrl: isMediaAssetId(reply.audio_data) ? await getMediaUrl(reply.audio_data) : (reply.audio_data || null),
      audioAssetId: isMediaAssetId(reply.audio_data) ? reply.audio_data : null,
    });
  }
}

async function loadMyStories() {
  const list = $('myStoriesList');
  list.replaceChildren();
  $('myStoriesStatus').textContent = 'Loading your stories…';
  const backend = clientOrMessage();
  if (!backend || !currentUser?.id) {
    $('myStoriesStatus').textContent = 'Sign in to see your stories.';
    return;
  }
  const { data, error } = await backend.from('stories')
      .select('id,title,is_public,created_at,narration_audio,narration_transcript')
    .eq('owner_id', currentUser.id)
    .order('created_at', { ascending: false });
  if (error) {
    $('myStoriesStatus').textContent = 'Your stories could not be loaded. Try again.';
    return;
  }
  if (!data?.length) {
    $('myStoriesStatus').textContent = 'Your saved stories will appear here.';
    return;
  }
  $('myStoriesStatus').textContent = `${data.length} ${data.length === 1 ? 'story' : 'stories'}`;
  for (const story of data) {
    const item = document.createElement('li');
    const details = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = story.title;
    const visibility = document.createElement('span');
    visibility.textContent = story.is_public ? 'Public' : 'Private';
    details.append(title, visibility);
    if (story.narration_audio) {
      const transcript = document.createElement('textarea');
      transcript.className = 'text-area story-transcript-input';
      transcript.rows = 2;
      transcript.maxLength = 12000;
      transcript.value = story.narration_transcript || '';
      transcript.setAttribute('aria-label', `Narration transcript for ${story.title}`);
      transcript.placeholder = 'Optional narration transcript';
      const saveTranscript = document.createElement('button');
      saveTranscript.className = 'ghost-btn';
      saveTranscript.type = 'button';
      saveTranscript.textContent = 'Save transcript';
      saveTranscript.addEventListener('click', async () => {
        saveTranscript.disabled = true;
        try {
          const { error } = await backend.from('stories').update({ narration_transcript: transcript.value.trim() })
            .eq('id', story.id).eq('owner_id', currentUser.id).select('id').single();
          if (error) throw error;
          setMessage('Narration transcript saved.');
        } catch { setMessage('Could not save the narration transcript. Try again.', 'error'); }
        finally { saveTranscript.disabled = false; }
      });
      details.append(transcript, saveTranscript);
    }
    const open = document.createElement('button');
    open.className = 'ghost-btn';
    open.type = 'button';
    open.textContent = 'Open';
    open.addEventListener('click', () => {
      const url = new URL('/', window.location.origin);
      url.searchParams.set('story', story.id);
      window.location.assign(url.toString());
    });
    const share = document.createElement('button');
    share.className = 'ghost-btn';
    share.type = 'button';
    share.textContent = story.is_public ? 'Private links only' : 'Share privately';
    share.disabled = story.is_public;
    share.title = story.is_public ? 'Make this story private before creating a limited-access link.' : 'Create an expiring link with an open limit.';
    share.addEventListener('click', () => {
      shareTargetStoryId = story.id;
      activeCreatedShareId = null;
      $('privateShareForm').reset();
      $('privateShareLimit').disabled = false;
      $('privateShareResult').classList.add('hidden');
      $('privateShareStatus').textContent = '';
      $('createPrivateShare').classList.remove('hidden');
      $('privateShareDialog').showModal();
      void refreshPrivateShares();
    });
    const attach = document.createElement('button');
    attach.className = 'ghost-btn';
    attach.type = 'button';
    attach.textContent = story.narration_audio ? 'Replace voice' : 'Add voice';
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'audio/webm,audio/ogg,audio/mp4';
    fileInput.hidden = true;
    fileInput.setAttribute('aria-label', `Choose narration audio for ${story.title}`);
    attach.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (!file) return;
      if (!['audio/webm', 'audio/ogg', 'audio/mp4'].includes(file.type) || file.size > 10 * 1024 * 1024) {
        setMessage('Choose a WebM, Ogg, or MP4 audio file under 10 MB.', 'error');
        return;
      }
      attach.disabled = true;
      setMessage('Uploading narration…');
      let uploadedId = null;
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = '';
        for (let offset = 0; offset < bytes.length; offset += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
        }
        uploadedId = await uploadMedia(`data:${file.type};base64,${btoa(binary)}`);
        const { data: savedStory, error: updateError } = await backend.from('stories')
          .update({ narration_audio: uploadedId })
          .eq('id', story.id)
          .eq('owner_id', currentUser.id)
          .select('id')
          .single();
        if (updateError || !savedStory) throw updateError || new Error('This story could not be updated.');
        if (story.narration_audio && isMediaAssetId(story.narration_audio)) {
          await deleteMedia(story.narration_audio).catch(() => {});
        }
        story.narration_audio = uploadedId;
        attach.textContent = 'Replace voice';
        setMessage('Narration attached. Open the story to hear it.', 'success');
        void loadMyStories();
      } catch (uploadError) {
        if (uploadedId) await deleteMedia(uploadedId).catch(() => {});
        setMessage(uploadError.message || 'Narration could not be attached. Try again.', 'error');
      } finally {
        attach.disabled = false;
      }
    });
    item.append(details, open, share, attach, fileInput);
    list.append(item);
  }
}

export function initPublishing({ getStory, setStory }) {
  $('privateShareInviteEmail').addEventListener('input', event => {
    const hasInvite = Boolean(event.currentTarget.value.trim());
    $('privateShareLimit').disabled = hasInvite;
    if (hasInvite) $('privateShareLimit').value = '1';
    else if ($('privateShareLimit').value === '1') $('privateShareLimit').value = '3';
      $('privateShareStatus').textContent = hasInvite ? 'This link will allow one successful unlock by the verified invited email.' : '';
  });
  $('closePrivateShare').addEventListener('click', () => $('privateShareDialog').close());
  $('privateShareForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (!shareTargetStoryId) return;
    const button = $('createPrivateShare');
    button.disabled = true;
    $('privateShareStatus').textContent = 'Creating your private link…';
    try {
      const result = await createPrivateShare({
        storyId: shareTargetStoryId,
        expiresInHours: Number($('privateShareExpiry').value),
        openLimit: Number($('privateShareLimit').value),
        passphrase: $('privateSharePassphrase').value,
        inviteeEmail: $('privateShareInviteEmail').value.trim().toLowerCase() || undefined,
      });
      activeCreatedShareId = result.id;
      const url = new URL('/', window.location.origin);
      url.searchParams.set('story', shareTargetStoryId);
      url.hash = `share=${encodeURIComponent(result.token)}`;
      $('privateShareUrl').value = url.toString();
      $('privateShareResult').classList.remove('hidden');
      $('privateShareStatus').textContent = result.inviteeEmail
        ? `Invite link created for ${result.inviteeEmail}. It expires ${new Date(result.expiresAt).toLocaleString()} after one successful unlock. Copy and send it to that address.`
        : `Link created. It expires ${new Date(result.expiresAt).toLocaleString()} after up to ${result.openLimit} successful unlocks.`;
      $('createPrivateShare').classList.add('hidden');
      $('privateSharePassphrase').value = '';
      void refreshPrivateShares();
    } catch (error) {
      $('privateShareStatus').textContent = error.message || 'Could not create the private link.';
    } finally { button.disabled = false; }
  });
  $('copyPrivateShare').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('privateShareUrl').value); $('privateShareStatus').textContent = 'Private link copied.'; }
    catch { $('privateShareUrl').select(); $('privateShareStatus').textContent = 'Select and copy the private link.'; }
  });
  $('revokePrivateShare').addEventListener('click', async () => {
    if (!activeCreatedShareId) return;
    $('revokePrivateShare').disabled = true;
    try {
      await revokePrivateShare(activeCreatedShareId);
      activeCreatedShareId = null;
      $('privateShareUrl').value = '';
      $('privateShareResult').classList.add('hidden');
      $('privateShareStatus').textContent = 'Private link revoked. It can no longer be opened.';
      $('createPrivateShare').classList.remove('hidden');
    } catch (error) { $('privateShareStatus').textContent = error.message; }
    finally { $('revokePrivateShare').disabled = false; }
  });
  $('publishPublic').addEventListener('change', event => {
    $('publishStory').textContent = event.currentTarget.checked ? 'Publish publicly' : 'Save privately';
    $('storyLinkLabel').textContent = event.currentTarget.checked ? 'Your public story link' : 'Your private story link';
  });

  $('btnUserSettings').addEventListener('click', () => {
    $('profileStatus').textContent = '';
    $('userSettingsStatus').textContent = '';
    $('profileNameInput').value = currentUser?.name || '';
    $('newEmail').value = '';
    $('userSettingsDialog').showModal();
    void loadMyStories();
    void loadModerationQueue();
  });

  $('ambientSoundPreference').addEventListener('change', event => {
    ambientSoundByDefault = event.currentTarget.checked;
    localStorage.setItem('echozine.ambientSoundByDefault', ambientSoundByDefault ? 'on' : 'off');
    $('userSettingsStatus').textContent = 'Preference saved in this browser.';
  });

  $('profileNameForm').addEventListener('submit', async event => {
    event.preventDefault();
    const name = $('profileNameInput').value.trim();
    if (!name || name.length > 80) {
      $('profileStatus').textContent = 'Enter a display name up to 80 characters.';
      return;
    }
    const button = $('saveProfileName');
    button.disabled = true;
    $('profileStatus').textContent = 'Saving display name…';
    try {
      const { error } = await getBackend().auth.updateUser({ name });
      if (error) throw error;
      const session = await getBackend().auth.getSession();
      if (session.error) throw session.error;
      currentUser = session.data.session?.user || currentUser;
      if (currentUser && !currentUser.name) currentUser = { ...currentUser, name };
      renderAuth();
      if ($('authorName') && !$('authorName').value.trim()) $('authorName').value = name;
      $('profileStatus').textContent = 'Display name saved.';
    } catch (error) {
      $('profileStatus').textContent = error.message || 'Could not save your display name. Try again.';
    } finally {
      button.disabled = false;
    }
  });

  $('changeEmailForm').addEventListener('submit', async event => {
    event.preventDefault();
    const newEmail = $('newEmail').value.trim();
    if (!newEmail || newEmail.toLowerCase() === currentUser?.email?.toLowerCase()) {
      $('userSettingsStatus').textContent = 'Enter a different email address.';
      return;
    }
    const button = $('saveNewEmail');
    button.disabled = true;
    $('userSettingsStatus').textContent = 'Requesting an email change…';
    try {
      const { error } = await getBackend().auth.changeEmail({
        newEmail,
        callbackURL: `${window.location.origin}/`,
      });
      if (error) throw error;
      $('changeEmailForm').reset();
      $('userSettingsStatus').textContent = 'A confirmation link was sent to your current email address. The new address applies after you confirm it.';
    } catch (error) {
      $('userSettingsStatus').textContent = error.message || 'Could not request the email change. Try again.';
    } finally {
      button.disabled = false;
    }
  });

  $('changePasswordForm').addEventListener('submit', async event => {
    event.preventDefault();
    const currentPassword = $('currentPassword').value;
    const newPassword = $('newPassword').value;
    if (newPassword !== $('confirmNewPassword').value) {
      $('userSettingsStatus').textContent = 'The new passwords do not match.';
      return;
    }
    if (newPassword.length < 9 || newPassword.length > 128) {
      $('userSettingsStatus').textContent = 'Use a new password between 9 and 128 characters.';
      return;
    }
    const button = $('saveNewPassword');
    button.disabled = true;
    $('userSettingsStatus').textContent = 'Changing password…';
    try {
      const { error } = await getBackend().auth.changePassword({ currentPassword, newPassword });
      if (error) throw error;
      $('changePasswordForm').reset();
      $('userSettingsStatus').textContent = 'Password changed.';
    } catch (error) {
      $('userSettingsStatus').textContent = error.message || 'Could not change your password. Check your current password and try again.';
    } finally {
      button.disabled = false;
    }
  });

  $('deleteAccountForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (!currentUser) {
      $('userSettingsStatus').textContent = 'Sign in again before deleting your account.';
      return;
    }
    if ($('deleteAccountConfirm').value.trim() !== 'DELETE') {
      $('userSettingsStatus').textContent = 'Type DELETE exactly as shown to confirm.';
      return;
    }
    const button = $('deleteAccountButton');
    button.disabled = true;
    $('userSettingsStatus').textContent = 'Deleting your account and stored content…';
    try {
      const result = await removeAccount($('deleteAccountPassword').value);
      localStorage.removeItem('echozine.ambientSoundByDefault');
      currentUser = null;
      isModerator = false;
      $('userSettingsDialog').close();
      setAuthMessage(result.mediaCleanupComplete
        ? 'Your EchoZine account and content were deleted.'
        : 'Your account was deleted. Some uploaded media cleanup is still pending. Contact support for help.', result.mediaCleanupComplete ? 'success' : 'info');
      window.location.assign('/');
    } catch (error) {
      $('userSettingsStatus').textContent = error.message || 'Could not delete your account. Your account is still active.';
    } finally {
      button.disabled = false;
    }
  });

  $('authSignInMode').addEventListener('click', () => {
    signUpMode = false;
    authPanelMode = 'signin';
    renderAuth();
  });

  $('authCreateMode').addEventListener('click', () => {
    signUpMode = true;
    authPanelMode = 'signin';
    renderAuth();
  });

  $('btnForgotPassword').addEventListener('click', () => {
    signUpMode = false;
    $('resetEmail').value = $('authEmail').value.trim();
    authPanelMode = 'request-reset';
    renderAuth();
    $('resetEmail').focus();
  });

  $('btnBackToSignIn').addEventListener('click', () => {
    authPanelMode = 'signin';
    renderAuth();
    $('authEmail').focus();
  });

  $('btnVerifyBack').addEventListener('click', () => {
    authPanelMode = 'signin';
    renderAuth();
    $('authEmail').focus();
  });

  $('btnResendVerification').addEventListener('click', async () => {
    if (Date.now() < verificationResendAllowedAt) return;
    let backend;
    try { backend = getBackend(); }
    catch (error) { setAuthMessage(error.message, 'error'); return; }
    const email = $('authEmail').value.trim();
    if (!email) {
      authPanelMode = 'signin';
      renderAuth();
      $('authEmail').focus();
      setAuthMessage('Enter your email address first.');
      return;
    }
    const button = $('btnResendVerification');
    button.disabled = true;
    try {
      const { error } = await backend.auth.resendVerificationEmail({ email, callbackURL: `${window.location.origin}/` });
      if (error) throw error;
      verificationResendAllowedAt = Date.now() + 60000;
      setAuthMessage(`If ${email} needs verification, a fresh link is on its way.`, 'success');
      updateVerificationResendButton();
      clearInterval(verificationResendTimer);
      verificationResendTimer = setInterval(() => {
        updateVerificationResendButton();
        if (Date.now() >= verificationResendAllowedAt) clearInterval(verificationResendTimer);
      }, 1000);
    } catch (error) {
      setAuthMessage(error.message || 'Could not resend the verification link. Try again shortly.', 'error');
      button.disabled = false;
    }
  });

  $('authForm').addEventListener('submit', async event => {
    event.preventDefault();
    let backend;
    try { backend = getBackend(); }
    catch (error) { setAuthMessage(error.message, 'error'); return; }
    const email = $('authEmail').value.trim();
    const password = $('authPassword').value;
    const name = $('authName').value.trim() || email.split('@')[0];
    $('authSubmit').disabled = true;
    setAuthMessage(signUpMode ? 'Creating your creator account…' : 'Signing you in…');
    try {
      if (signUpMode) {
        const created = await backend.auth.signUp.email({ email, password, name, callbackURL: `${window.location.origin}/` });
        if (created.error) throw created.error;
        if (!created.data?.session) {
          signUpMode = false;
          authPanelMode = 'signin';
          renderAuth();
          setAuthMessage(`If this address can be registered, a verification link is on its way to ${email}. Verify it, then sign in.`, 'success');
          return;
        }
      }
      const signedIn = await backend.auth.signIn.email({ email, password });
      if (signedIn.error) {
        if (signedIn.error.code === 'EMAIL_NOT_VERIFIED') {
          verificationResendAllowedAt = Date.now() + 60000;
          authPanelMode = 'verify-email';
          renderAuth();
          updateVerificationResendButton();
          clearInterval(verificationResendTimer);
          verificationResendTimer = setInterval(() => {
            updateVerificationResendButton();
            if (Date.now() >= verificationResendAllowedAt) clearInterval(verificationResendTimer);
          }, 1000);
          setAuthMessage(`We sent a verification link to ${email}. Verify your address, return here, and sign in.`, 'info');
          return;
        }
        throw signedIn.error;
      }
      const session = await backend.auth.getSession();
      if (session.error) throw session.error;
      const user = session.data.session?.user;
      currentUser = user ? { ...user, email: user.email || email } : null;
      if (!currentUser) throw new Error('Sign-in did not establish a session.');
      void refreshModeratorAccess();
      renderAuth();
      renderStoryOwnerActions();
      $('coverOverlay').classList.add('hidden');
      $('coverOverlay').classList.remove('account-open');
      setAuthMessage('You are signed in. You can now save a story or leave a scene reply.');
    } catch (error) {
      const messages = {
        INVALID_EMAIL_OR_PASSWORD: 'That email and password did not match.',
        USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'An account already uses that email. Switch to sign in.',
        PASSWORD_TOO_SHORT: 'Use a password with at least 9 characters.',
      };
      setAuthMessage(messages[error.code] || 'We could not complete sign-in. Check the details and try again.', 'error');
    } finally {
      $('authSubmit').disabled = false;
    }
  });

  $('resetRequestForm').addEventListener('submit', async event => {
    event.preventDefault();
    let backend;
    try { backend = getBackend(); }
    catch (error) { setAuthMessage(error.message, 'error'); return; }
    const email = $('resetEmail').value.trim();
    const redirectTo = new URL('/', window.location.origin);
    redirectTo.searchParams.set('reset', '1');
    const button = $('resetRequestForm').querySelector('button[type="submit"]');
    button.disabled = true;
    setAuthMessage('Requesting a reset link…');
    try {
      const { error } = await backend.auth.requestPasswordReset({ email, redirectTo: redirectTo.toString() });
      if (error) throw error;
      setAuthMessage('If an account uses that email, a password reset link is on its way.', 'success');
    } catch (error) {
      setAuthMessage(error.message || 'Could not request a reset link. Try again shortly.', 'error');
    } finally {
      button.disabled = false;
    }
  });

  $('resetPasswordForm').addEventListener('submit', async event => {
    event.preventDefault();
    const token = new URLSearchParams(window.location.search).get('token');
    const password = $('resetNewPassword').value;
    if (!token) { setAuthMessage('This reset link is missing or expired. Request another one.', 'error'); return; }
    if (password !== $('resetConfirmPassword').value) { setAuthMessage('The passwords do not match.', 'error'); return; }
    let backend;
    try { backend = getBackend(); }
    catch (error) { setAuthMessage(error.message, 'error'); return; }
    const button = $('resetPasswordForm').querySelector('button[type="submit"]');
    button.disabled = true;
    setAuthMessage('Saving your new password…');
    try {
      const { error } = await backend.auth.resetPassword({ token, newPassword: password });
      if (error) throw error;
      await backend.auth.signOut();
      currentUser = null;
      isModerator = false;
      window.history.replaceState(null, '', '/');
      $('resetPasswordForm').reset();
      authPanelMode = 'signin';
      signUpMode = false;
      renderAuth();
      setAuthMessage('Password updated. Sign in with your new password.', 'success');
    } catch (error) {
      setAuthMessage(error.message || 'Could not update your password. Request a fresh reset link.', 'error');
    } finally {
      button.disabled = false;
    }
  });

  $('signOut').addEventListener('click', async () => {
    const button = $('signOut');
    button.disabled = true;
    try {
      const { error } = await getBackend().auth.signOut();
      if (error) throw error;
      currentUser = null;
      authPanelMode = 'signin';
      signUpMode = false;
      renderAuth();
      renderStoryOwnerActions();
      $('userSettingsDialog').close();
      const onLanding = !$('coverOverlay').classList.contains('hidden');
      $(onLanding ? 'btnOpenAccount' : 'btnAccount').focus();
      setAuthMessage('Signed out. Public stories remain available to read.');
    } catch {
      $('profileStatus').textContent = 'Could not sign out. Please try again.';
    } finally {
      button.disabled = false;
    }
  });

  $('btnReportStory').addEventListener('click', () => {
    const story = getStory();
    if (!loadedStory?.is_public || !story?.id || story.id !== loadedStory.id) {
      setReportMessage('Only a published story can be reported.', 'error');
      return;
    }
    if (!currentUser) {
      setAuthMessage('Sign in to report a story.', 'info');
      window.EchoZineOpenAccount?.();
      return;
    }
    $('storyReportPanel').classList.remove('hidden');
    $('reportReason').focus();
  });

  $('btnCancelReport').addEventListener('click', () => {
    $('storyReportPanel').classList.add('hidden');
    $('storyReportForm').reset();
    setReportMessage('');
  });

  $('storyReportForm').addEventListener('submit', async event => {
    event.preventDefault();
    const backend = clientOrMessage();
    const story = getStory();
    if (!backend || !currentUser || !loadedStory?.is_public || story?.id !== loadedStory.id) {
      setReportMessage('Sign in and open a published story before reporting it.', 'error');
      return;
    }
    const button = $('storyReportForm').querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const { data, error } = await backend.from('story_reports').insert({
        story_id: loadedStory.id,
        reason: $('reportReason').value,
        details: $('reportDetails').value.trim(),
      }).select('id').single();
      if (error) {
        if (error.code === '23505' || error.code === 'WRITE_CONFLICT') {
          setReportMessage('You have already reported this story.', 'error');
        } else {
          setReportMessage('Your report could not be saved. Please try again.', 'error');
        }
        return;
      }
      let emailAlertSent = true;
      try { await notifyModeration(data.id); } catch { emailAlertSent = false; }
      $('storyReportForm').reset();
      setReportMessage(emailAlertSent
        ? 'Your report was sent to EchoZine moderation. The story owner can see it in their story settings.'
        : 'Your report was saved for moderation, but the email alert could not be sent.', emailAlertSent ? 'success' : 'error');
    } catch {
      setReportMessage('Your report could not be saved right now. Please try again.', 'error');
    } finally {
      button.disabled = false;
    }
  });

  $('publishStory').addEventListener('click', async () => {
    const backend = clientOrMessage();
    if (!backend) return;
    if (!currentUser) { setMessage('Sign in to save your story.', 'error'); return; }
    const story = getStory();
    if (!story?.beats?.length) { setMessage('Create a story preview first.', 'error'); return; }
    const uploadedMediaIds = [];
    const media = [];
    let narration = null;
    $('publishStory').disabled = true;
    setMessage('Getting your story ready…');
    try {
      for (const beat of story.beats) {
        if (beat.imageAssetId) media.push(beat.imageAssetId);
        else if (beat.imageData?.startsWith('data:')) {
          const id = await uploadMedia(beat.imageData);
          uploadedMediaIds.push(id);
          media.push(id);
        } else media.push(null);
      }
      if (story.narrationAssetId) narration = story.narrationAssetId;
      else if (story.narrationData?.startsWith('data:')) {
        narration = await uploadMedia(story.narrationData);
        uploadedMediaIds.push(narration);
      }
    } catch (error) {
      await Promise.allSettled(uploadedMediaIds.map(deleteMedia));
      $('publishStory').disabled = false;
      setMessage(error.message || 'Could not upload story media.', 'error');
      return;
    }
    const payload = {
      author_name: $('authorName').value.trim() || currentUser.email?.split('@')[0] || 'EchoZine creator',
      title: story.title.slice(0, 120),
      context: (story.place || '').slice(0, 180),
      story_text: story.beats.map(beat => `${beat.title}: ${beat.quote} ${beat.body}`).join('\n\n').slice(0, 12000),
      scenes: story.beats.map(beat => ({
        title: beat.title,
        quote: beat.quote,
        body: beat.body,
        ambient: beat.ambient,
        mood: beat.mood,
      })),
      media,
      narration_audio: narration,
      narration_transcript: ($('studioNarrationTranscript').value.trim() || story.narrationTranscript || '').slice(0, 12000),
      is_public: $('publishPublic').checked,
    };
    setMessage('Saving your story…');
    try {
      const { data, error } = await backend.from('stories').insert(payload).select('id,title').single();
      if (error) throw error;
      const published = { ...story, id: data.id, byline: `${payload.author_name} · published story` };
      setStory(published);
      localStorage.removeItem('echozine.storyDraft.v1');
      $('draftStatus').textContent = 'Story saved. The local draft was cleared.';
      loadedStory = { id: data.id, owner_id: currentUser.id, is_public: payload.is_public, media, narration_audio: narration };
      renderStoryOwnerActions();
      const link = new URL(window.location.href);
      link.searchParams.set('story', data.id);
      $('storyLink').value = link.toString();
      $('storyLinkPanel').classList.remove('hidden');
      $('storyLinkLabel').textContent = payload.is_public ? 'Your public story link' : 'Your private story link';
      setMessage(payload.is_public
        ? 'Your story is public. Anyone with the link can read it.'
        : 'Your story is saved privately. Only you can open it while signed in.');
    } catch (error) {
      await Promise.allSettled(uploadedMediaIds.map(deleteMedia));
      setMessage(error.code === '42501' || error.code === 'WRITE_CONFLICT'
        ? 'Your story could not be saved with this account. Please sign in again.'
        : 'Your story could not be saved right now. Your preview is still here.', 'error');
    } finally {
      $('publishStory').disabled = false;
    }
  });

  $('copyStoryLink').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('storyLink').value);
      setMessage('Story link copied.');
    } catch {
      $('storyLink').select();
      setMessage('Select and copy the story link.');
    }
  });

  $('toggleStoryVisibility').addEventListener('click', async () => {
    const backend = clientOrMessage();
    if (!backend || !loadedStory || !currentUser) return;
    const nextVisibility = !loadedStory.is_public;
    $('toggleStoryVisibility').disabled = true;
    setMessage(nextVisibility ? 'Making your story public…' : 'Making your story private…');
    try {
      const { error } = await backend.from('stories')
        .update({ is_public: nextVisibility }).eq('id', loadedStory.id).select('id').single();
      if (error) throw error;
      loadedStory.is_public = nextVisibility;
      renderStoryOwnerActions();
      $('storyLinkLabel').textContent = nextVisibility ? 'Your public story link' : 'Your private story link';
      setMessage(nextVisibility ? 'Your story is public again.' : 'Your story is private. Its share link no longer opens for readers.');
    } catch {
      setMessage('Could not update story visibility. Please try again.', 'error');
    } finally {
      $('toggleStoryVisibility').disabled = false;
    }
  });

  $('deleteStory').addEventListener('click', async () => {
    const backend = clientOrMessage();
    if (!backend || !loadedStory || !currentUser) return;
    if (!window.confirm('Delete this story and its scene replies? This cannot be undone.')) return;
    $('deleteStory').disabled = true;
    setMessage('Deleting your story…');
    try {
      await deleteStoryWithMedia(loadedStory.id);
      loadedStory = null;
      $('storyOwnerActions').classList.add('hidden');
      $('storyLinkPanel').classList.add('hidden');
      setMessage('Your story, replies, and stored media were deleted.');
    } catch (error) {
      const latest = await backend.from('stories').select('is_public').eq('id', loadedStory.id).maybeSingle();
      if (latest.data) loadedStory.is_public = latest.data.is_public;
      renderStoryOwnerActions();
      setMessage(error.message || 'Could not delete the story. Please try again.', 'error');
      $('deleteStory').disabled = false;
    }
  });

  window.EchoZineSaveReply = async reply => {
    const backend = clientOrMessage();
    const story = getStory();
    if (!backend || !story?.id) return { ok: false, message: 'Open a published story and sign in to leave a lasting reply.' };
    if (!currentUser) return { ok: false, message: 'Sign in to attach a reply to this story.' };
    let audioAssetId = null;
    try {
      if (reply.audioData?.startsWith('data:')) audioAssetId = await uploadMedia(reply.audioData);
      const { data, error } = await backend.from('story_replies').insert({
        story_id: story.id,
        author_name: reply.author.slice(0, 80),
        scene_index: reply.sceneIndex,
        note: reply.note.slice(0, 240),
        x: Math.round(reply.x),
        y: Math.round(reply.y),
        audio_data: audioAssetId,
      }).select('id').single();
      if (error) throw error;
      setMessage('Your reply is now attached to this scene.');
      return { ok: true, id: data.id, audioAssetId };
    } catch {
      if (audioAssetId) await deleteMedia(audioAssetId).catch(() => {});
      return { ok: false, message: 'Could not save that scene reply. Please try again.' };
    }
  };

  const redirectParams = new URLSearchParams(window.location.search);
  const hasResetToken = Boolean(redirectParams.get('token'));
  const emailVerificationRedirect = redirectParams.has('code');
  if (hasResetToken) {
    authPanelMode = 'reset-password';
    $('coverOverlay').classList.remove('hidden');
    $('coverOverlay').classList.add('account-open');
    $('coverAuthPanel').classList.remove('hidden');
  }
  $('authStatus').textContent = hasResetToken
    ? 'Choose a new password for your EchoZine account.'
    : 'Create an account or sign in to save a story or reply.';
  renderAuth();
  const backend = clientOrMessage();
  if (!backend) return;

  const sessionPromise = backend.auth.getSession();
  sessionPromise.then(({ data, error }) => {
    if (error) { setAuthMessage('Sign in is temporarily unavailable.', 'error'); return; }
    currentUser = data.session?.user || null;
    void refreshModeratorAccess();
    renderAuth();
    renderStoryOwnerActions();
    if (currentUser && !hasResetToken) {
      $('coverOverlay').classList.add('hidden');
      $('coverOverlay').classList.remove('account-open');
      $('coverAuthPanel').classList.add('hidden');
    }
    if (emailVerificationRedirect && currentUser) {
      setAuthMessage('Email verified. You are signed in.', 'success');
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('code');
      window.history.replaceState(null, '', `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`);
    }
  }).catch(() => setAuthMessage('Sign in is temporarily unavailable.', 'error'));

  const sharedId = new URLSearchParams(window.location.search).get('story');
  const shareToken = new URLSearchParams(window.location.hash.slice(1)).get('share');
  if (shareToken) {
    $('coverOverlay').classList.add('hidden');
    $('emptyReader').classList.remove('hidden');
    $('emptyReaderHeading').textContent = 'Private story link';
    $('emptyReaderMessage').textContent = 'Unlock this limited-access story link to continue.';
    $('privateUnlockForm').classList.remove('hidden');
    const storageKey = `echozine.privateShare.${shareToken}`;
    $('privateUnlockForm').addEventListener('submit', async event => {
      event.preventDefault();
      const button = $('privateUnlockButton');
      button.disabled = true;
      $('privateUnlockStatus').textContent = 'Checking this private link…';
      try {
        activeShareSession = sessionStorage.getItem(storageKey);
        let storyData;
        if (activeShareSession) {
          try { storyData = await getPrivateSharedStory(activeShareSession); }
          catch { activeShareSession = null; sessionStorage.removeItem(storageKey); }
        }
        if (!storyData) {
          const unlocked = await unlockPrivateShare(shareToken, $('privateUnlockPassphrase').value);
          activeShareSession = unlocked.sessionToken;
          sessionStorage.setItem(storageKey, activeShareSession);
          storyData = await getPrivateSharedStory(activeShareSession);
        }
        if (sharedId && storyData.id !== sharedId) throw new Error('This link does not match the requested story.');
        const story = await toPublicStory(storyData, id => getMediaUrl(id, activeShareSession));
        story.shareSession = activeShareSession;
        loadedStory = storyData;
        $('privateUnlockForm').classList.add('hidden');
        await setStory(story);
      } catch (error) {
        $('privateUnlockStatus').textContent = error.message || 'This private story could not be opened.';
      } finally { button.disabled = false; }
    });
    return;
  }
  if (!sharedId) return;
  const storyId = sharedId;
  sessionPromise.then(async () => {
  const { data, error } = await backend.from('stories').select('id,owner_id,author_name,title,context,story_text,scenes,media,narration_audio,narration_transcript,is_public')
      .eq('id', storyId).maybeSingle();
    if (error) {
      showUnavailableStory('We could not open this story. Try the link again in a moment.');
      return;
    }
    if (!data || (!data.is_public && !currentUser)) {
      showUnavailableStory('This story is private or unavailable. Ask its creator for a public link, or start a story of your own.');
      return;
    }
    const story = await toPublicStory(data);
    loadedStory = data;
    renderStoryOwnerActions();
    await loadReplies(data.id, story);
    setStory(story);
    $('coverOverlay').classList.add('hidden');
    $('storyLink').value = window.location.href;
    $('storyLinkPanel').classList.remove('hidden');
  }).catch(() => showUnavailableStory('We could not open this story. Try the link again in a moment.'));
}
