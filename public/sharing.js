const $ = id => document.getElementById(id);
const MAX_LINK_CHARS = 50000;

function toBase64Url(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  const binary = atob(base64);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

function safeBackground(value) {
  return typeof value === 'string' && /^url\("data:image\/(?:svg\+xml|png|jpeg|webp);/.test(value) ? value : null;
}

async function encodeStory(story) {
  const payload = {
    version: 1,
    title: story.title,
    place: story.place || '',
    byline: story.byline || 'An EchoZine story',
    narrationData: story.narrationData || null,
    beats: story.beats.map(beat => ({
      id: beat.id,
      chapter: beat.chapter,
      time: beat.time,
      title: beat.title,
      ambient: beat.ambient,
      mood: beat.mood,
      quote: beat.quote,
      body: beat.body,
      imageData: beat.imageData || null,
      bg: safeBackground(beat.bg),
      pins: (beat.pins || []).map(pin => ({
        id: pin.id,
        author: pin.author,
        note: pin.note,
        x: pin.x,
        y: pin.y,
        audioData: pin.audioData || (typeof pin.audioUrl === 'string' && pin.audioUrl.startsWith('data:audio/') ? pin.audioUrl : null),
      })),
    })),
  };
  const raw = new TextEncoder().encode(JSON.stringify(payload));
  if (typeof CompressionStream !== 'function') throw new Error('This browser cannot compress a share link. Try the latest version of a modern browser.');
  const compressed = await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  const encoded = toBase64Url(new Uint8Array(compressed));
  if (encoded.length > MAX_LINK_CHARS) throw new Error('This story is too large for a share link. Try fewer photos or a shorter narration, then create the link again.');
  return `${window.location.origin}${window.location.pathname}#story=${encoded}`;
}

async function decodeStory(value) {
  if (typeof DecompressionStream !== 'function') throw new Error('This browser cannot open compressed story links. Try the latest version of a modern browser.');
  const compressed = fromBase64Url(value);
  const raw = await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  if (raw.byteLength > 8_000_000) throw new Error('This shared story is too large to open safely.');
  const payload = JSON.parse(new TextDecoder().decode(raw));
  if (payload.version !== 1 || typeof payload.title !== 'string' || !Array.isArray(payload.beats) || payload.beats.length < 1 || payload.beats.length > 20) {
    throw new Error('This link does not contain a valid EchoZine story.');
  }
  return {
    id: `shared-${crypto.randomUUID()}`,
    slug: '/shared-story',
    title: payload.title.slice(0, 120),
    place: String(payload.place || '').slice(0, 180),
    byline: String(payload.byline || 'An EchoZine story').slice(0, 120),
    narrationData: typeof payload.narrationData === 'string' ? payload.narrationData : null,
    narrationUrl: typeof payload.narrationData === 'string' ? payload.narrationData : null,
    beats: payload.beats.map((beat, index) => {
      const imageData = typeof beat.imageData === 'string' && beat.imageData.startsWith('data:image/') ? beat.imageData : null;
      return {
        id: String(beat.id || `scene-${index}`),
        chapter: String(beat.chapter || `Scene ${index + 1} / ${payload.beats.length}`).slice(0, 40),
        time: String(beat.time || '').slice(0, 40),
        title: String(beat.title || `Scene ${index + 1}`).slice(0, 120),
        ambient: String(beat.ambient || 'Soft Rain').slice(0, 40),
        mood: ['rain', 'cafe', 'night'].includes(beat.mood) ? beat.mood : 'rain',
        quote: String(beat.quote || '').slice(0, 1000),
        body: String(beat.body || '').slice(0, 2000),
        imageData,
        bg: imageData ? `url("${imageData}")` : safeBackground(beat.bg) || 'linear-gradient(135deg, #182b42, #405c73 55%, #15151d)',
        pins: Array.isArray(beat.pins) ? beat.pins.slice(0, 100).map(pin => ({
          id: String(pin.id || crypto.randomUUID()),
          author: String(pin.author || 'Reader').slice(0, 80),
          note: String(pin.note || '').slice(0, 240),
          x: Number.isFinite(pin.x) ? Math.min(92, Math.max(8, pin.x)) : 50,
          y: Number.isFinite(pin.y) ? Math.min(90, Math.max(10, pin.y)) : 50,
          audioData: typeof pin.audioData === 'string' && pin.audioData.startsWith('data:audio/') ? pin.audioData : null,
          audioUrl: typeof pin.audioData === 'string' && pin.audioData.startsWith('data:audio/') ? pin.audioData : null,
        })) : [],
      };
    }),
  };
}

export async function initStorySharing({ getStory, setStory }) {
  const status = $('publishStatus');
  const showMessage = (message, tone = 'info') => {
    status.textContent = message;
    status.dataset.tone = tone;
  };
  window.EchoZineShowMessage = showMessage;

  $('publishStory').addEventListener('click', async () => {
    const button = $('publishStory');
    button.disabled = true;
    showMessage('Packing the scenes into a shareable link…');
    try {
      const link = await encodeStory(getStory());
      $('storyLink').value = link;
      $('storyLinkPanel').classList.remove('hidden');
      showMessage('Share link ready. The story travels in the link; EchoZine does not upload it to a story database.');
    } catch (error) {
      showMessage(error.message || 'Could not create a share link. Your story preview is still here.', 'error');
    } finally {
      button.disabled = false;
    }
  });

  $('copyStoryLink').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('storyLink').value);
      showMessage('Story link copied. Anyone with it can open the story.');
    } catch {
      $('storyLink').select();
      showMessage('Select and copy the story link.');
    }
  });

  window.EchoZineSaveReply = async () => ({ ok: true });
  const shared = window.location.hash.match(/^#story=([A-Za-z0-9_-]+)$/);
  if (shared) {
    showMessage('Opening the shared story…');
    try {
      const story = await decodeStory(shared[1]);
      setStory(story);
      $('coverOverlay').classList.add('hidden');
      $('storyLink').value = window.location.href;
      $('storyLinkPanel').classList.remove('hidden');
      showMessage('This story was carried in the link. Add a scene pin, then refresh the link to pass along your version.');
    } catch (error) {
      showMessage(error.message || 'Could not open this story link.', 'error');
    }
  }
}
