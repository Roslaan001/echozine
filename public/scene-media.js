function imageLoads(url, createImage) {
  return new Promise(resolve => {
    const image = createImage();
    image.onload = () => resolve(true);
    image.onerror = () => resolve(false);
    image.src = url;
  });
}

export async function resolveSceneImage(beat, getMediaUrl, createImage = () => new Image()) {
  const originalUrl = beat.imageData;
  if (!originalUrl) return null;
  if (await imageLoads(originalUrl, createImage)) return originalUrl;
  if (!beat.imageAssetId) return null;
  try {
    const freshUrl = await getMediaUrl(beat.imageAssetId);
    if (!freshUrl || freshUrl === originalUrl || !await imageLoads(freshUrl, createImage)) return null;
    beat.imageData = freshUrl;
    beat.bg = `url("${freshUrl}")`;
    return freshUrl;
  } catch (_) {
    return null;
  }
}
