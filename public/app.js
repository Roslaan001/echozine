import { initPublishing } from './publishing.js';
import { getMediaUrl } from './media.js';
import { installNarrationRecovery } from './narration.js';
import { resolveSceneImage } from './scene-media.js';

const resolveCurrentMedia = id => getMediaUrl(id, currentZine?.shareSession || null);

// EchoZine — photo and voice stories

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "\'": "&#39;" })[char]);
}

function makeSvgScene(c1, c2, c3, accent, motif) {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${c1}"/>
          <stop offset="55%" stop-color="${c2}"/>
          <stop offset="100%" stop-color="${c3}"/>
        </linearGradient>
        <radialGradient id="glow" cx="65%" cy="32%" r="45%">
          <stop offset="0%" stop-color="${accent}" stop-opacity="0.55"/>
          <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="1200" height="900" fill="url(#g)"/>
      <rect width="1200" height="900" fill="url(#glow)"/>
      ${motif}
    </svg>`;
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
}

let currentZine = null;
let activeBeatIdx = 0;
let soundEnabled = false;
let isPlaying = false;
let audioCtx = null;
let ambientGain = null;
let ambientNodes = [];
let recordedPinUrl = null;
let recordedPinData = null;
let mediaRecorder = null;
let studioPhotos = [];
let studioImageData = [];
let studioRecordingUrl = null;
let studioRecordingData = null;
let studioMediaRecorder = null;
let studioRecordingStream = null;
let studioStopTimer = null;
let selectedMood = "rain";
let pendingPinCoords = { x: 50, y: 45 };
const draftStorageKey = "echozine.storyDraft.v1";
let draftSaveTimer = null;

function queueDraftSave() {
  const status = document.getElementById("draftStatus");
  if (!status) return;
  status.textContent = "Saving draft…";
  clearTimeout(draftSaveTimer);
  draftSaveTimer = setTimeout(() => {
    const draft = {
      title: document.getElementById("studioTitle").value,
      place: document.getElementById("studioPlace").value,
      storyText: document.getElementById("studioTranscript").value,
      narrationTranscript: document.getElementById("studioNarrationTranscript").value,
      mood: selectedMood,
      photos: studioImageData,
      narrationData: studioRecordingData,
      savedAt: new Date().toISOString(),
    };
    try {
      if (!draft.title && !draft.place && !draft.storyText && !draft.narrationTranscript && !draft.photos.length && !draft.narrationData) {
        localStorage.removeItem(draftStorageKey);
        status.textContent = "Drafts save in this browser as you work.";
        return;
      }
      localStorage.setItem(draftStorageKey, JSON.stringify(draft));
      status.textContent = `Draft saved in this browser at ${new Date(draft.savedAt).toLocaleTimeString()}.`;
    } catch {
      status.textContent = "This draft is too large for browser storage. Remove a photo or shorter audio clip, then try again.";
    }
  }, 500);
}

function restoreLocalDraft() {
  const status = document.getElementById("draftStatus");
  try {
    const saved = localStorage.getItem(draftStorageKey);
    if (!saved) return;
    const draft = JSON.parse(saved);
    document.getElementById("studioTitle").value = draft.title || "";
    document.getElementById("studioPlace").value = draft.place || "";
    document.getElementById("studioTranscript").value = draft.storyText || "";
    document.getElementById("studioNarrationTranscript").value = draft.narrationTranscript || "";
    selectedMood = ["rain", "cafe", "night"].includes(draft.mood) ? draft.mood : "rain";
    document.querySelectorAll("#moodPills .pill").forEach(pill => pill.classList.toggle("active", pill.dataset.mood === selectedMood));
    studioImageData = Array.isArray(draft.photos) ? draft.photos.slice(0, 6) : [];
    studioPhotos = studioImageData.map(dataUrl => `url("${dataUrl}")`);
    const strip = document.getElementById("photoPreviewStrip");
    strip.replaceChildren();
    for (const dataUrl of studioImageData) {
      const image = document.createElement("img");
      image.src = dataUrl;
      image.alt = "Saved story image preview";
      strip.append(image);
    }
    document.getElementById("photoUploadLabel").textContent = studioImageData.length
      ? `${studioImageData.length} photo(s) ready`
      : "Click to add up to 6 photos";
    if (typeof draft.narrationData === "string" && draft.narrationData.startsWith("data:")) {
      studioRecordingData = draft.narrationData;
      void fetch(studioRecordingData).then(response => response.blob()).then(blob => {
        studioRecordingUrl = URL.createObjectURL(blob);
        document.getElementById("btnRecordStudio").textContent = "✓ Saved narration · record again";
      }).catch(() => {});
    }
    if (status) status.textContent = `Draft restored from ${new Date(draft.savedAt || Date.now()).toLocaleString()}.`;
  } catch {
    if (status) status.textContent = "A saved draft could not be restored. It remains in this browser.";
  }
}

function clearSavedDraft(message = "Draft discarded from this browser.") {
  localStorage.removeItem(draftStorageKey);
  document.getElementById("draftStatus").textContent = message;
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

async function compactImage(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  let quality = 0.62;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length > 110000 && quality > 0.38) {
    quality -= 0.06;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  if (dataUrl.length > 140000) throw new Error('Choose a smaller image for this story.');
  return dataUrl;
}

function initAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    ambientGain = audioCtx.createGain();
    ambientGain.gain.value = 0.0;
    ambientGain.connect(audioCtx.destination);
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
}

function playAmbientMood(mood) {
  if (!soundEnabled) return;
  initAudio();
  ambientNodes.forEach(n => { try { n.stop(); } catch (_) {} });
  ambientNodes = [];

  if (mood === "rain") {
    const bufferSize = audioCtx.sampleRate * 2;
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * 0.25;
    const noise = audioCtx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = audioCtx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 650;
    noise.connect(filter);
    filter.connect(ambientGain);
    noise.start();
    ambientNodes.push(noise);
  } else {
    const freqs = mood === "cafe" ? [196, 246.94, 293.66] : [110, 164.81, 220];
    freqs.forEach((f, idx) => {
      const osc = audioCtx.createOscillator();
      osc.type = idx === 0 ? "sine" : "triangle";
      osc.frequency.value = f;
      const g = audioCtx.createGain();
      g.gain.value = idx === 0 ? 0.06 : 0.025;
      osc.connect(g);
      g.connect(ambientGain);
      osc.start();
      ambientNodes.push(osc);
    });
  }
  ambientGain.gain.cancelScheduledValues(audioCtx.currentTime);
  ambientGain.gain.linearRampToValueAtTime(0.35, audioCtx.currentTime + 0.6);
}

function stopAmbient() {
  if (!audioCtx || !ambientGain) return;
  ambientGain.gain.cancelScheduledValues(audioCtx.currentTime);
  ambientGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.015);
  const nodesToStop = ambientNodes;
  ambientNodes = [];
  window.setTimeout(() => {
    nodesToStop.forEach(node => { try { node.stop(); } catch (_) {} });
  }, 100);
}

function renderZine() {
  const hasStory = Boolean(currentZine?.beats?.length);
  document.getElementById("emptyReader").classList.toggle("hidden", hasStory);
  document.querySelector(".visual-stage").classList.toggle("hidden", !hasStory);
  document.getElementById("storyColumn").classList.toggle("hidden", !hasStory);
  document.getElementById("btnSoundToggle").disabled = !hasStory;
  document.getElementById("btnPlayPause").disabled = !hasStory;
  document.getElementById("btnAddPin").disabled = !hasStory;
  if (!hasStory) {
    isPlaying = false;
    soundEnabled = false;
    window.speechSynthesis?.cancel();
    document.getElementById("waveform").classList.remove("active");
    const narration = document.getElementById("storyNarration");
    narration.pause();
    narration.removeAttribute("src");
    narration.hidden = true;
    document.getElementById("narrationTranscriptDetails").hidden = true;
    document.getElementById("beatsContainer").replaceChildren();
    document.getElementById("progressRail").replaceChildren();
    document.getElementById("sceneArt").style.background = "";
    document.getElementById("pinsLayer").replaceChildren();
    stopAmbient();
    return;
  }
  document.getElementById("storySlug").textContent = currentZine.place || "EchoZine story";
  document.getElementById("storyTitle").textContent = currentZine.title;
  document.getElementById("storyByline").textContent = currentZine.byline || "Created in EchoZine Studio";
  const narration = document.getElementById("storyNarration");
  if (currentZine.narrationUrl) {
    narration.src = currentZine.narrationUrl;
    narration.hidden = false;
  }
  else { narration.pause(); narration.removeAttribute("src"); narration.hidden = true; }
  const transcriptDetails = document.getElementById("narrationTranscriptDetails");
  const narrationTranscript = currentZine.narrationTranscript?.trim() || "";
  transcriptDetails.hidden = !currentZine.narrationUrl || !narrationTranscript;
  document.getElementById("narrationTranscriptText").textContent = narrationTranscript;

  const container = document.getElementById("beatsContainer");
  const rail = document.getElementById("progressRail");
  container.innerHTML = "";
  rail.innerHTML = "";

  currentZine.beats.forEach((beat, idx) => {
    const card = document.createElement("article");
    card.className = `beat-card ${idx === 0 ? "active" : ""}`;
    card.innerHTML = `
      <div class="beat-top"><span>${escapeHtml(beat.chapter)}</span><span>${escapeHtml(beat.time)}</span></div>
      <h3>${escapeHtml(beat.title)}</h3>
      <blockquote class="beat-quote">“${escapeHtml(beat.quote)}”</blockquote>
      <p class="beat-body">${escapeHtml(beat.body)}</p>
    `;
    card.addEventListener("click", () => selectBeat(idx, true));
    container.appendChild(card);

    const dot = document.createElement("button");
    dot.className = `rail-dot ${idx === 0 ? "active" : ""}`;
    dot.title = beat.chapter;
    dot.addEventListener("click", () => {
      selectBeat(idx, true);
      document.querySelectorAll(".beat-card")[idx]?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    rail.appendChild(dot);
  });

  selectBeat(0, false);
}

installNarrationRecovery(
  document.getElementById("storyNarration"),
  () => currentZine?.narrationAssetId,
  resolveCurrentMedia,
);

function renderCaptionWords(text, highlightCharIndex = -1) {
  const words = text.split(" ");
  let cursor = 0;
  document.getElementById("liveCaption").innerHTML = words.map(w => {
    const start = cursor;
    cursor += w.length + 1;
    const isSpoken = highlightCharIndex >= 0 && start <= highlightCharIndex;
    return `<span class="word ${isSpoken ? "spoken" : ""}">${escapeHtml(w)}</span>`;
  }).join(" ");
}

function selectBeat(idx, speakIfPlaying = false) {
  activeBeatIdx = idx;
  const beat = currentZine.beats[idx];
  if (!beat) return;

  document.querySelectorAll(".beat-card").forEach((el, i) => el.classList.toggle("active", i === idx));
  document.querySelectorAll(".rail-dot").forEach((el, i) => el.classList.toggle("active", i === idx));

  const sceneArt = document.getElementById("sceneArt");
  sceneArt.style.backgroundImage = beat.imageAssetId
    ? (beat.fallbackBg || "linear-gradient(135deg, #182b42, #405c73 55%, #15151d)")
    : beat.bg;
  if (beat.imageAssetId) {
    const storyAtSelection = currentZine;
    resolveSceneImage(beat, resolveCurrentMedia).then(imageUrl => {
      if (imageUrl && currentZine === storyAtSelection && currentZine.beats[activeBeatIdx] === beat) {
        sceneArt.style.backgroundImage = beat.bg;
      }
    });
  }
  document.getElementById("hudChapter").textContent = beat.chapter;
  document.getElementById("hudAmbient").textContent = `Ambient: ${beat.ambient}`;
  renderCaptionWords(`${beat.quote} ${beat.body}`, -1);

  renderPins(beat);
  if (soundEnabled) playAmbientMood(beat.mood);
  if (speakIfPlaying && isPlaying) speakBeat(idx);
}

function renderPins(beat) {
  const layer = document.getElementById("pinsLayer");
  layer.innerHTML = "";
  document.getElementById("pinCountBadge").textContent =
    `${beat.pins.length} voice pin${beat.pins.length === 1 ? "" : "s"} on this beat`;

  beat.pins.forEach(pin => {
    const btn = document.createElement("button");
    btn.className = "voice-pin";
    btn.style.left = `${pin.x}%`;
    btn.style.top = `${pin.y}%`;
    btn.innerHTML = `<strong>${escapeHtml(pin.author)}:</strong> <span>${escapeHtml(pin.note)}</span>`;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      btn.classList.add("playing");
      if (pin.audioUrl) {
        const audio = new Audio(pin.audioUrl);
        audio.onended = () => btn.classList.remove("playing");
        audio.play();
      } else if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(`${pin.author} says: ${pin.note}`);
        u.rate = 1.05;
        u.onend = () => btn.classList.remove("playing");
        window.speechSynthesis.speak(u);
      } else {
        setTimeout(() => btn.classList.remove("playing"), 1200);
      }
    });
    layer.appendChild(btn);
  });
}

function speakBeat(idx) {
  const beat = currentZine.beats[idx];
  if (!beat || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const fullText = `${beat.quote} ${beat.body}`;
  renderCaptionWords(fullText, 0);

  const utter = new SpeechSynthesisUtterance(fullText);
  utter.rate = 0.98;
  utter.onboundary = (e) => {
    if (typeof e.charIndex === "number") renderCaptionWords(fullText, e.charIndex);
  };
  utter.onend = () => {
    renderCaptionWords(fullText, fullText.length);
    if (isPlaying && idx + 1 < currentZine.beats.length) {
      selectBeat(idx + 1, true);
      document.querySelectorAll(".beat-card")[idx + 1]?.scrollIntoView({ behavior: "smooth", block: "center" });
    } else {
      setPlaying(false);
      toggleSound(false);
    }
  };
  window.speechSynthesis.speak(utter);
}

function setPlaying(playing) {
  if (playing && !currentZine?.beats?.length) return;
  isPlaying = playing;
  document.getElementById("btnPlayPause").textContent = playing ? "⏸ Pause" : "▶ Auto-Play";
  document.getElementById("waveform").classList.toggle("active", playing);
  if (playing) {
    const ambientSoundPreference = localStorage.getItem("echozine.ambientSoundByDefault") !== "off";
    if (!soundEnabled && ambientSoundPreference) toggleSound(true);
    speakBeat(activeBeatIdx);
  } else if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

function toggleSound(forceState) {
  soundEnabled = typeof forceState === "boolean" ? forceState : !soundEnabled;
  document.getElementById("btnSoundToggle").textContent = soundEnabled ? "🔊 Sound On" : "🔇 Sound Off";
  if (soundEnabled && currentZine?.beats?.length) playAmbientMood(currentZine.beats[activeBeatIdx].mood);
  else if (soundEnabled) soundEnabled = false;
  else stopAmbient();
}

// Click-anywhere-on-photo to place a pin at exact (x, y)
function openPinModal(x, y) {
  pendingPinCoords = { x, y };
  recordedPinUrl = null;
  recordedPinData = null;
  document.getElementById("recStatus").textContent = "Ready (or save without mic)";
  document.getElementById("pinTargetBeat").textContent = currentZine.beats[activeBeatIdx].chapter;
  document.getElementById("pinCoordsText").textContent = `${Math.round(x)}%, ${Math.round(y)}%`;
  document.getElementById("pinModal").classList.remove("hidden");
  document.getElementById("pinAuthor").focus();
}

function closePinModal() {
  document.getElementById("pinModal").classList.add("hidden");
  document.getElementById("btnAddPin").focus();
}

document.getElementById("pinModal").addEventListener("keydown", event => {
  const modal = event.currentTarget;
  if (event.key === "Escape") {
    closePinModal();
    return;
  }
  if (event.key !== "Tab") return;
  const controls = [...modal.querySelectorAll("button:not([disabled]), input:not([disabled]), textarea:not([disabled])")];
  const first = controls[0];
  const last = controls.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

document.getElementById("pinsLayer").addEventListener("click", (e) => {
  const rect = e.currentTarget.getBoundingClientRect();
  const x = Math.max(12, Math.min(88, ((e.clientX - rect.left) / rect.width) * 100));
  const y = Math.max(14, Math.min(86, ((e.clientY - rect.top) / rect.height) * 100));
  openPinModal(x, y);
});

document.getElementById("btnAddPin").addEventListener("click", () => openPinModal(50, 48));
document.getElementById("btnCancelPin").addEventListener("click", closePinModal);

document.getElementById("btnRecPin").addEventListener("click", async () => {
  const status = document.getElementById("recStatus");
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    mediaRecorder = new MediaRecorder(stream, { audioBitsPerSecond: 32000 });
    mediaRecorder.ondataavailable = e => chunks.push(e.data);
    mediaRecorder.onstop = async () => {
      const blob = new Blob(chunks, { type: "audio/webm" });
      recordedPinUrl = URL.createObjectURL(blob);
      try {
        recordedPinData = await blobToDataUrl(blob);
        status.textContent = "✓ 5s voice clip ready";
      } catch {
        status.textContent = "Clip recorded for this session only";
      }
      stream.getTracks().forEach(t => t.stop());
    };
    mediaRecorder.start();
    status.textContent = "● Recording (5s)...";
    setTimeout(() => { if (mediaRecorder.state === "recording") mediaRecorder.stop(); }, 5000);
  } catch {
    status.textContent = "Mic unavailable — will use text-to-voice playback!";
  }
});

document.getElementById("btnSavePin").addEventListener("click", async () => {
  const author = document.getElementById("pinAuthor").value.trim() || "Guest";
  const note = document.getElementById("pinNoteText").value.trim() || "Loved this beat!";
  const pin = {
    id: `pin-${Date.now()}`,
    author, note,
    x: pendingPinCoords.x,
    y: pendingPinCoords.y,
    audioUrl: recordedPinUrl
  };
  if (currentZine.id && window.EchoZineSaveReply) {
    const saved = await window.EchoZineSaveReply({
      author, note, x: pin.x, y: pin.y, sceneIndex: activeBeatIdx, audioData: recordedPinData,
    });
    if (!saved.ok) {
      document.getElementById("pinModal").classList.add("hidden");
      switchView("studio");
      if (window.EchoZineShowMessage) window.EchoZineShowMessage(saved.message, 'error');
      return;
    }
    pin.id = saved.id;
    pin.audioAssetId = saved.audioAssetId || null;
  }
  currentZine.beats[activeBeatIdx].pins.push(pin);
  renderPins(currentZine.beats[activeBeatIdx]);
  closePinModal();
});

document.getElementById("btnCreateFirstStory").addEventListener("click", () => {
  document.getElementById("coverOverlay").classList.add("hidden");
  document.getElementById("coverOverlay").classList.remove("account-open");
  document.getElementById("coverAuthPanel").classList.add("hidden");
  switchView("studio");
  toggleSound(false);
  document.getElementById("studioHeading").focus();
});
document.getElementById("btnEmptyCreateStory").addEventListener("click", () => {
  document.getElementById("coverOverlay").classList.add("hidden");
  switchView("studio");
  document.getElementById("studioHeading").focus();
});
document.getElementById("btnOpenAccount").addEventListener("click", () => {
  const accountButton = document.getElementById("btnAccount");
  if (!accountButton.classList.contains("hidden")) showAccountPanel();
  else document.getElementById("btnUserSettings").click();
});
document.getElementById("btnAccount").addEventListener("click", showAccountPanel);
document.getElementById("btnStudioAccount").addEventListener("click", showAccountPanel);
document.getElementById("btnCloseAccount").addEventListener("click", () => {
  const cover = document.getElementById("coverOverlay");
  cover.classList.add("hidden");
  cover.classList.remove("account-open");
});
document.getElementById("btnContinuePublish").addEventListener("click", focusPublishSection);

function showAccountPanel() {
  const cover = document.getElementById("coverOverlay");
  cover.classList.remove("hidden");
  cover.classList.add("account-open");
  document.getElementById("coverAuthPanel").classList.remove("hidden");
  const heading = document.getElementById("accountHeading");
  heading.scrollIntoView({ behavior: "smooth", block: "center" });
  heading.focus({ preventScroll: true });
}
window.EchoZineOpenAccount = showAccountPanel;

function focusPublishSection() {
  const heading = document.getElementById("publishHeading");
  heading.scrollIntoView({ behavior: "smooth", block: "center" });
  heading.focus({ preventScroll: true });
}
document.getElementById("btnSoundToggle").addEventListener("click", () => {
  toggleSound();
  localStorage.setItem("echozine.ambientSoundByDefault", soundEnabled ? "on" : "off");
});
document.getElementById("btnPlayPause").addEventListener("click", () => setPlaying(!isPlaying));

function switchView(view) {
  const isReader = view === "reader";
  document.getElementById("readerView").classList.toggle("hidden", !isReader);
  document.getElementById("studioView").classList.toggle("hidden", isReader);
  document.getElementById("btnViewReader").classList.toggle("active", isReader);
  document.getElementById("btnViewStudio").classList.toggle("active", !isReader);
  if (!isReader) setPlaying(false);
}
document.getElementById("btnViewReader").addEventListener("click", () => switchView("reader"));
document.getElementById("btnViewStudio").addEventListener("click", () => switchView("studio"));
document.getElementById("btnJumpStudio").addEventListener("click", () => switchView("studio"));
document.getElementById("btnHome").addEventListener("click", () => {
  setPlaying(false);
  window.history.replaceState(null, "", "/");
  document.getElementById("coverAuthPanel").classList.add("hidden");
  document.getElementById("coverOverlay").classList.remove("hidden", "account-open");
  switchView("reader");
});

// Studio
document.querySelectorAll("#moodPills .pill").forEach(pill => {
  pill.addEventListener("click", () => {
    document.querySelectorAll("#moodPills .pill").forEach(p => p.classList.remove("active"));
    pill.classList.add("active");
    selectedMood = pill.dataset.mood;
    queueDraftSave();
  });
});

document.getElementById("photoUpload").addEventListener("change", async (e) => {
  studioPhotos = [];
  studioImageData = [];
  const strip = document.getElementById("photoPreviewStrip");
  strip.innerHTML = "";
  const files = Array.from(e.target.files).slice(0, 6);
  for (const file of files) {
    try {
      const dataUrl = await compactImage(file);
      studioImageData.push(dataUrl);
      studioPhotos.push(`url("${dataUrl}")`);
      const img = document.createElement("img");
      img.src = dataUrl;
      img.alt = "Selected story image preview";
      strip.appendChild(img);
    } catch (error) {
      document.getElementById("photoUploadLabel").textContent = error.message;
    }
  }
  document.getElementById("photoUploadLabel").textContent = `${studioPhotos.length} photo(s) ready`;
  queueDraftSave();
});

document.getElementById("btnRecordStudio").addEventListener("click", async () => {
  const button = document.getElementById("btnRecordStudio");
  if (studioMediaRecorder?.state === "recording") { clearTimeout(studioStopTimer); studioMediaRecorder.stop(); return; }
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    button.textContent = "Mic recording unavailable";
    return;
  }
  try {
    studioRecordingData = null;
    studioRecordingStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    studioMediaRecorder = new MediaRecorder(studioRecordingStream, { audioBitsPerSecond: 48000 });
    studioMediaRecorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    studioMediaRecorder.onstop = async () => {
      if (studioRecordingUrl) URL.revokeObjectURL(studioRecordingUrl);
      const blob = new Blob(chunks, { type: studioMediaRecorder.mimeType || "audio/webm" });
      studioRecordingUrl = URL.createObjectURL(blob);
      try {
        studioRecordingData = await blobToDataUrl(blob);
        if (studioRecordingData.length > 360000) {
          studioRecordingData = null;
          button.textContent = "Narration is too long · record a shorter clip";
          queueDraftSave();
        } else {
          button.textContent = "✓ Narration recorded · record again";
          queueDraftSave();
        }
      } catch {
        studioRecordingData = null;
        button.textContent = "Narration ready for this session";
        queueDraftSave();
      }
      studioRecordingStream?.getTracks().forEach(track => track.stop());
      studioRecordingStream = null;
    };
    studioMediaRecorder.start();
    button.textContent = "■ Stop narration";
    studioStopTimer = setTimeout(() => {
      if (studioMediaRecorder?.state === "recording") studioMediaRecorder.stop();
    }, 20000);
  } catch {
    studioRecordingStream?.getTracks().forEach(track => track.stop());
    studioRecordingStream = null;
    button.textContent = "Mic permission unavailable";
  }
});

document.getElementById("btnGenerateZine").addEventListener("click", () => {
  const transcript = document.getElementById("studioTranscript").value.trim();
  const place = document.getElementById("studioPlace").value.trim();
  if (!transcript) { document.getElementById("studioTranscript").focus(); return; }
  const steps = document.querySelectorAll("#pipelineSteps li");
  const resultBox = document.getElementById("pipelineResult");
  resultBox.classList.add("hidden");
  steps.forEach(s => s.classList.remove("running", "done"));
  currentZine = null;
  renderZine();
  const sentences = transcript.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length > 20) {
    document.getElementById("studioTranscript").focus();
    document.querySelector("#pipelineResult .result-badge").textContent = "Story needs fewer scenes";
    document.getElementById("resultSummary").textContent = "Keep your story to 20 scenes or fewer. Shorten the text or combine a few sentences, then create the preview again.";
    document.getElementById("pipelineResult").classList.remove("hidden");
    return;
  }
  document.querySelector("#pipelineResult .result-badge").textContent = "✓ Preview ready";
  const title = document.getElementById("studioTitle").value.trim() || "Untitled Story";
  const palettes = [
    makeSvgScene("#171529", "#312e81", "#090a14", "#f59e0b", `<circle cx="580" cy="380" r="180" fill="#f59e0b" opacity="0.22"/>`),
    makeSvgScene("#1b1310", "#451a03", "#0c0908", "#fb7185", `<circle cx="680" cy="420" r="200" fill="#fb7185" opacity="0.2"/>`),
    makeSvgScene("#091926", "#164e63", "#060d14", "#38bdf8", `<circle cx="480" cy="360" r="190" fill="#38bdf8" opacity="0.22"/>`)
  ];

  currentZine = {
    slug: `/zine/${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    title,
    place,
    byline: "Created in EchoZine Studio · local browser preview",
    narrationUrl: studioRecordingUrl,
    narrationData: studioRecordingData,
    narrationTranscript: document.getElementById("studioNarrationTranscript").value.trim(),
    beats: sentences.map((sentence, idx) => ({
      id: `gen-${idx}`,
      chapter: `Scene ${idx + 1} / ${sentences.length}`,
      time: `00:${String(idx * 12).padStart(2, "0")} – 00:${String((idx + 1) * 12).padStart(2, "0")}`,
      title: `Scene ${idx + 1}`,
      ambient: selectedMood === "rain" ? "Soft Rain" : selectedMood === "cafe" ? "Warm Café" : "Night Drone",
      mood: selectedMood,
      quote: sentence,
      body: "",
      bg: studioPhotos[idx] || palettes[idx % palettes.length],
      imageData: studioImageData[idx] || null,
      pins: []
    }))
  };
  steps[0]?.classList.add("done");
  steps[1]?.classList.add("done");
  document.getElementById("resultSummary").textContent =
    `Your preview has ${currentZine.beats.length} scenes. Review it, then choose who can see it.`;
  resultBox.classList.remove("hidden");
});

for (const fieldId of ["studioTitle", "studioPlace", "studioTranscript", "studioNarrationTranscript"]) {
  document.getElementById(fieldId).addEventListener("input", queueDraftSave);
}

document.getElementById("discardDraft").addEventListener("click", () => {
  if (!window.confirm("Discard the saved draft and clear these studio fields?")) return;
  document.getElementById("studioTitle").value = "";
  document.getElementById("studioPlace").value = "";
  document.getElementById("studioTranscript").value = "";
  document.getElementById("studioNarrationTranscript").value = "";
  document.getElementById("photoUpload").value = "";
  document.getElementById("photoPreviewStrip").replaceChildren();
  document.getElementById("photoUploadLabel").textContent = "Click to add up to 6 photos";
  studioImageData = [];
  studioPhotos = [];
  if (studioRecordingUrl) URL.revokeObjectURL(studioRecordingUrl);
  studioRecordingUrl = null;
  studioRecordingData = null;
  document.getElementById("btnRecordStudio").textContent = "Record narration";
  selectedMood = "rain";
  document.querySelectorAll("#moodPills .pill").forEach(pill => pill.classList.toggle("active", pill.dataset.mood === selectedMood));
  clearSavedDraft();
});

document.getElementById("btnOpenGenerated").addEventListener("click", () => {
  renderZine();
  switchView("reader");
});

window.addEventListener("scroll", () => {
  if (document.getElementById("readerView").classList.contains("hidden") || isPlaying) return;
  const cards = document.querySelectorAll(".beat-card");
  let closest = 0, minDist = Infinity;
  cards.forEach((card, i) => {
    const dist = Math.abs(card.getBoundingClientRect().top - window.innerHeight * 0.35);
    if (dist < minDist) { minDist = dist; closest = i; }
  });
  if (closest !== activeBeatIdx) selectBeat(closest, false);
});

restoreLocalDraft();
renderZine();
initPublishing({
  getStory: () => currentZine,
  setStory: story => {
    currentZine = story;
    renderZine();
    if (new URLSearchParams(window.location.search).has('story')) {
      document.getElementById("coverOverlay").classList.add("hidden");
    }
  },
});
