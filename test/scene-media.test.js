import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSceneImage } from '../public/scene-media.js';

function imageFactory(outcomes) {
  return () => {
    const image = {};
    Object.defineProperty(image, 'src', {
      set(url) {
        queueMicrotask(() => {
          if (outcomes[url]) image.onload?.();
          else image.onerror?.();
        });
      },
    });
    return image;
  };
}

test('refreshes an expired scene photo and returns the working signed URL', async () => {
  const beat = {
    imageData: 'https://media.example/expired-photo',
    imageAssetId: 'scene-photo-id',
    bg: 'url("https://media.example/expired-photo")',
  };
  const requestedIds = [];
  const fresh = 'https://media.example/fresh-photo';
  const result = await resolveSceneImage(beat, async id => {
    requestedIds.push(id);
    return fresh;
  }, imageFactory({ [fresh]: true }));

  assert.equal(result, fresh);
  assert.deepEqual(requestedIds, ['scene-photo-id']);
  assert.equal(beat.imageData, fresh);
  assert.equal(beat.bg, `url("${fresh}")`);
});

test('keeps the fallback when a local preview image fails', async () => {
  const beat = { imageData: 'data:image/png;base64,broken', imageAssetId: null };
  let requestCount = 0;
  const result = await resolveSceneImage(beat, async () => {
    requestCount += 1;
    return 'https://media.example/fresh-photo';
  }, imageFactory({}));

  assert.equal(result, null);
  assert.equal(requestCount, 0);
});
