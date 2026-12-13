import { getBackend } from './backend-client.js';

const $ = id => document.getElementById(id);
const DEMO_ID = '9e1cf6ea-7d6d-4c8d-9a7d-63034c4d3e44';
let signUpMode = false;
let currentUser = null;

function setMessage(message, tone = 'info') {
  const node = $('publishStatus');
  node.textContent = message;
  node.dataset.tone = tone;
}

function clientOrMessage() {
  try { return getBackend(); }
  catch (error) { setMessage(error.message, 'error'); return null; }
}

function renderAuth() {
  $('authName').classList.toggle('hidden', !signUpMode);
  $('authSubmit').textContent = signUpMode ? 'Create account' : 'Sign in';
  $('authModeToggle').textContent = signUpMode ? 'I already have an account' : 'Create an account';
  $('authForm').classList.toggle('hidden', Boolean(currentUser));
  $('signedInPanel').classList.toggle('hidden', !currentUser);
  if (currentUser) {
    $('signedInLabel').textContent = `Signed in as ${currentUser.email || 'EchoZine creator'}`;
  }
}

function toPublicStory(row) {
  const scenes = Array.isArray(row.scenes) ? row.scenes : [];
  const media = Array.isArray(row.media) ? row.media : [];
  const moods = [
    'linear-gradient(135deg, #182b42, #405c73 55%, #15151d)',
    'linear-gradient(135deg, #36251e, #8c6548 55%, #241a20)',
    'linear-gradient(135deg, #101c2f, #294a5b 55%, #111521)',
  ];
  const beats = scenes.map((scene, index) => ({
    id: `${row.id}-${index}`,
    chapter: `Scene ${index + 1} / ${scenes.length}`,
    time: `00:${String(index * 12).padStart(2, '0')}`,
    title: scene.title || `Scene ${index + 1}`,
    ambient: scene.ambient || 'Soft Rain',
    mood: scene.mood || 'rain',
    quote: scene.quote || '',
    body: scene.body || '',
    imageData: media[index] || null,
    bg: media[index] ? `url("${media[index]}")` : moods[index % moods.length],
    pins: [],
  }));
  return {
    id: row.id,
    slug: `/story/${row.id}`,
    title: row.title,
    place: row.context || '',
    byline: `${row.author_name || 'EchoZine creator'} · published story`,
    narrationUrl: row.narration_audio || null,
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
      audioUrl: reply.audio_data || null,
    });
  }
}

export function initPublishing({ getStory, setStory }) {
  $('authModeToggle').addEventListener('click', () => {
    signUpMode = !signUpMode;
    renderAuth();
  });

  $('authForm').addEventListener('submit', async event => {
    event.preventDefault();
    const backend = clientOrMessage();
    if (!backend) return;
    const email = $('authEmail').value.trim();
    const password = $('authPassword').value;
    const name = $('authName').value.trim() || email.split('@')[0];
    $('authSubmit').disabled = true;
    setMessage(signUpMode ? 'Creating your creator account…' : 'Signing you in…');
    try {
      if (signUpMode) {
        const created = await backend.auth.signUp.email({ email, password, name });
        if (created.error) throw created.error;
      }
      const signedIn = await backend.auth.signIn.email({ email, password });
      if (signedIn.error) throw signedIn.error;
      const session = await backend.auth.getSession();
      if (session.error) throw session.error;
      currentUser = session.data.session?.user || { email };
      renderAuth();
      setMessage('You are signed in. Publish a story or leave a scene reply.');
    } catch (error) {
      const messages = {
        INVALID_EMAIL_OR_PASSWORD: 'That email and password did not match.',
        USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'An account already uses that email. Switch to sign in.',
        PASSWORD_TOO_SHORT: 'Use a longer password.',
      };
      setMessage(messages[error.code] || 'We could not complete sign-in. Check the details and try again.', 'error');
    } finally {
      $('authSubmit').disabled = false;
    }
  });

  $('signOut').addEventListener('click', async () => {
    const backend = clientOrMessage();
    if (!backend) return;
    const { error } = await backend.auth.signOut();
    if (error) { setMessage('Could not sign out. Please try again.', 'error'); return; }
    currentUser = null;
    renderAuth();
    setMessage('Signed out. Public stories remain available to read.');
  });

  $('publishStory').addEventListener('click', async () => {
    const backend = clientOrMessage();
    if (!backend) return;
    if (!currentUser) { setMessage('Sign in before publishing your story.', 'error'); return; }
    const story = getStory();
    if (!story?.beats?.length) { setMessage('Create a story preview first.', 'error'); return; }
    const media = story.beats.map(beat => beat.imageData || null);
    const narration = story.narrationData || null;
    const mediaSize = media.reduce((total, image) => total + (image?.length || 0), narration?.length || 0);
    if (mediaSize > 800000) {
      setMessage('This story is too large to publish. Use fewer or smaller photos and a shorter narration.', 'error');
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
      is_public: true,
    };
    $('publishStory').disabled = true;
    setMessage('Publishing your story…');
    try {
      const { data, error } = await backend.from('stories').insert(payload).select('id,title').single();
      if (error) throw error;
      const published = { ...story, id: data.id, byline: `${payload.author_name} · published story` };
      setStory(published);
      const link = new URL(window.location.href);
      link.searchParams.set('story', data.id);
      $('storyLink').value = link.toString();
      $('storyLinkPanel').classList.remove('hidden');
      setMessage('Your story is live. Copy the link to share it.');
    } catch (error) {
      setMessage(error.code === '42501' || error.code === 'WRITE_CONFLICT'
        ? 'The story could not be published with this account. Please sign in again.'
        : 'Your story could not be published right now. Your local preview is still here.', 'error');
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

  window.EchoZineSaveReply = async reply => {
    const backend = clientOrMessage();
    const story = getStory();
    if (!backend || !story?.id) return { ok: false, message: 'Open a published story and sign in to leave a lasting reply.' };
    if (!currentUser) return { ok: false, message: 'Sign in to attach a reply to this story.' };
    const { data, error } = await backend.from('story_replies').insert({
      story_id: story.id,
      author_name: reply.author.slice(0, 80),
      scene_index: reply.sceneIndex,
      note: reply.note.slice(0, 240),
      x: Math.round(reply.x),
      y: Math.round(reply.y),
      audio_data: reply.audioData || null,
    }).select('id').single();
    if (error) return { ok: false, message: 'Could not save that scene reply. Please try again.' };
    setMessage('Your reply is now attached to this scene.');
    return { ok: true, id: data.id };
  };

  $('authStatus').textContent = 'Connect to EchoZine to publish and respond.';
  renderAuth();
  const backend = clientOrMessage();
  if (!backend) return;

  $('authForm').classList.remove('hidden');
  $('signedInPanel').classList.add('hidden');

  backend.auth.getSession().then(({ data, error }) => {
    if (error) { setMessage('Sign in is temporarily unavailable.', 'error'); return; }
    currentUser = data.session?.user || null;
    renderAuth();
  }).catch(() => setMessage('Sign in is temporarily unavailable.', 'error'));

  const sharedId = new URLSearchParams(window.location.search).get('story');
  const storyId = sharedId || DEMO_ID;
  backend.from('stories').select('id,author_name,title,context,story_text,scenes,media,narration_audio,is_public')
    .eq('id', storyId).maybeSingle()
    .then(async ({ data, error }) => {
      if (error) { setMessage('Could not load this story. Refresh the page or try again later.', 'error'); return; }
      if (!data?.is_public && !currentUser) {
        setMessage('This story is private or unavailable.', 'error');
        return;
      }
      if (!data) {
        if (sharedId) setMessage('That story link is unavailable.', 'error');
        return;
      }
      const story = toPublicStory(data);
      await loadReplies(data.id, story);
      setStory(story);
      if (sharedId) {
        $('coverOverlay').classList.add('hidden');
        $('storyLink').value = window.location.href;
        $('storyLinkPanel').classList.remove('hidden');
      }
    }).catch(() => setMessage('Could not load this story. Refresh the page or try again later.', 'error'));
}
