import test from 'node:test';
import assert from 'node:assert/strict';
import { installNarrationRecovery } from '../public/narration.js';

class MockAudio extends EventTarget {
  src = 'https://media.example/expired';
  currentSrc = this.src;
  loadCount = 0;

  load() {
    this.loadCount += 1;
    this.currentSrc = this.src;
  }
}

const flushMicrotasks = async () => {
  await new Promise(resolve => setImmediate(resolve));
};

test('refreshes an expired narration URL and allows a later expiry recovery', async () => {
  const audio = new MockAudio();
  const requestedIds = [];
  let linkNumber = 1;
  const cleanup = installNarrationRecovery(audio, () => 'story-media-id', async id => {
    requestedIds.push(id);
    return `https://media.example/fresh-${linkNumber++}`;
  });

  audio.dispatchEvent(new Event('error'));
  await flushMicrotasks();
  assert.equal(audio.src, 'https://media.example/fresh-1');
  assert.equal(audio.loadCount, 1);
  assert.deepEqual(requestedIds, ['story-media-id']);

  audio.dispatchEvent(new Event('error'));
  await flushMicrotasks();
  assert.equal(audio.src, 'https://media.example/fresh-1');
  assert.equal(requestedIds.length, 1, 'does not spin on a repeatedly failing replacement');

  audio.dispatchEvent(new Event('loadeddata'));
  audio.dispatchEvent(new Event('error'));
  await flushMicrotasks();
  assert.equal(audio.src, 'https://media.example/fresh-2');
  assert.equal(requestedIds.length, 2);

  cleanup();
});

test('does not request a signed URL when the story has no uploaded narration asset', async () => {
  const audio = new MockAudio();
  let requestCount = 0;
  const cleanup = installNarrationRecovery(audio, () => null, async () => {
    requestCount += 1;
    return 'https://media.example/fresh';
  });

  audio.dispatchEvent(new Event('error'));
  await flushMicrotasks();
  assert.equal(requestCount, 0);
  assert.equal(audio.loadCount, 0);
  cleanup();
});
