export function installNarrationRecovery(audio, getAssetId, getMediaUrl) {
  let refreshAttempts = 0;
  const onLoaded = () => { refreshAttempts = 0; };
  const onError = async () => {
    const assetId = getAssetId();
    const failedSource = audio.currentSrc || audio.src;
    if (!assetId || !failedSource || refreshAttempts >= 1) return;
    refreshAttempts += 1;
    try {
      const freshUrl = await getMediaUrl(assetId);
      if (freshUrl && freshUrl !== failedSource) {
        audio.src = freshUrl;
        audio.load();
      }
    } catch (_) {
      // Keep the browser's native playback error visible if renewal fails.
    }
  };
  audio.addEventListener('loadeddata', onLoaded);
  audio.addEventListener('error', onError);
  return () => {
    audio.removeEventListener('loadeddata', onLoaded);
    audio.removeEventListener('error', onError);
  };
}
