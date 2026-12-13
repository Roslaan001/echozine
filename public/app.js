import { initPublishing } from './publishing.js';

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

const ZINE_LIBRARY = {
  kyoto: {
    id: "9e1cf6ea-7d6d-4c8d-9a7d-63034c4d3e44",
    slug: "/zine/midnight-rain-kyoto",
    place: "Pontocho Alley, Kyoto",
    title: "Midnight Rain in Kyoto",
    byline: "Illustrative demo story · not a recorded interview",
    beats: [
      {
        id: "k1", chapter: "Beat 1 / 4", time: "00:00 – 00:14", title: "Lanterns on Wet Cobblestone",
        ambient: "Soft Rain", mood: "rain",
        quote: "The whole alley turned into a mirror ten seconds after the storm broke.",
        body: "I stepped under a cedar awning in Pontocho Alley, hit record on a voice memo, and watched amber lantern light stretch across the wet stone.",
        bg: makeSvgScene("#0f172a", "#1e293b", "#090d16", "#f59e0b",
          `<circle cx="780" cy="280" r="90" fill="#fbbf24" opacity="0.22"/>
           <rect x="740" y="220" width="80" height="120" rx="40" fill="#f59e0b" opacity="0.75"/>
           <ellipse cx="780" cy="720" rx="180" ry="26" fill="#f59e0b" opacity="0.25"/>
           <path d="M0 640 L1200 600 L1200 900 L0 900 Z" fill="#05070c" opacity="0.65"/>`),
        pins: [{ id: "p1", author: "Nadia", note: "The lantern reflection feels like a film still!", x: 64, y: 42, audioUrl: null }]
      },
      {
        id: "k2", chapter: "Beat 2 / 4", time: "00:14 – 00:29", title: "Steam from a Six-Seat Counter",
        ambient: "Warm Café", mood: "cafe",
        quote: "A cedar door slid open and warm broth fogged up my camera lens.",
        body: "Inside, an elderly chef poured dashi in silence while a tiny radio played 1970s bossa nova. Nobody looked at a screen.",
        bg: makeSvgScene("#1f1612", "#3b2314", "#120c09", "#fb923c",
          `<circle cx="420" cy="420" r="170" fill="#fb923c" opacity="0.2"/>
           <path d="M320 620 Q420 540 520 620 Z" fill="#f97316" opacity="0.35"/>
           <path d="M390 480 Q360 390 410 310 M450 480 Q480 390 430 300" stroke="#fde68a" stroke-width="6" fill="none" opacity="0.35"/>`),
        pins: [{ id: "p2", author: "Tunde", note: "I can literally hear the rain outside this ramen bar.", x: 38, y: 55, audioUrl: null }]
      },
      {
        id: "k3", chapter: "Beat 3 / 4", time: "00:29 – 00:44", title: "The Last Train Over Kamogawa",
        ambient: "Night Drone", mood: "night",
        quote: "Three lit carriages glided across the river like a paper lantern.",
        body: "By midnight the street was empty. Just footsteps, distant steel on wet rails, and the feeling of being wide awake in a quiet city.",
        bg: makeSvgScene("#081124", "#102a43", "#050914", "#38bdf8",
          `<rect x="0" y="500" width="1200" height="12" fill="#38bdf8" opacity="0.5"/>
           <rect x="260" y="468" width="420" height="32" rx="6" fill="#e0f2fe" opacity="0.75"/>
           <rect x="260" y="540" width="420" height="18" rx="9" fill="#38bdf8" opacity="0.22"/>`),
        pins: []
      },
      {
        id: "k4", chapter: "Beat 4 / 4", time: "00:44 – 00:58", title: "Keeping the Sound, Not Just the Photo",
        ambient: "Soft Rain", mood: "rain",
        quote: "Photos freeze what a place looked like. Sound brings back how it felt.",
        body: "EchoZine pairs your voice, ambient texture, and reader voice-note pins into one living page anyone can open at a single link.",
        bg: makeSvgScene("#13111c", "#2d1b4e", "#090812", "#c084fc",
          `<circle cx="600" cy="410" r="210" fill="#c084fc" opacity="0.16"/>
           <circle cx="600" cy="410" r="130" stroke="#f59e0b" stroke-width="2" fill="none" opacity="0.45"/>
           <circle cx="600" cy="410" r="70" stroke="#38bdf8" stroke-width="2" fill="none" opacity="0.55"/>`),
        pins: []
      }
    ]
  },
  lagos: {
    slug: "/zine/lagos-dawn-danfo-to-marina",
    place: "Oshodi to Marina, Lagos",
    title: "Lagos Dawn: From Danfo to Marina",
    byline: "Illustrative sample · replace with a memory shared with permission",
    beats: [
      {
        id: "l1", chapter: "Beat 1 / 3", time: "00:00 – 00:15", title: "5:40 AM Over Third Mainland",
        ambient: "Night Drone", mood: "night",
        quote: "Lagoon mist sits low over the bridge while yellow headlights stitch the dark.",
        body: "Before the rush hits, the whole lagoon breathes. Fishermen push wooden canoes past the bridge pillars in near silence.",
        bg: makeSvgScene("#0c1428", "#1e3a5f", "#080d18", "#facc15",
          `<rect x="0" y="540" width="1200" height="10" fill="#facc15" opacity="0.55"/>
           <circle cx="880" cy="300" r="110" fill="#f59e0b" opacity="0.25"/>
           <path d="M0 640 Q300 600 600 640 T1200 640 L1200 900 L0 900 Z" fill="#061224" opacity="0.8"/>`),
        pins: [{ id: "lp1", author: "Seyi", note: "Third Mainland at 5:40 AM is a whole different planet!", x: 48, y: 45, audioUrl: null }]
      },
      {
        id: "l2", chapter: "Beat 2 / 3", time: "00:15 – 00:30", title: "Kerosene Lamps & Hot Akara",
        ambient: "Warm Café", mood: "cafe",
        quote: "The smell of fresh akara and fried yam wakes the street faster than any alarm.",
        body: "Conductors call routes in rhythmic shorthand while commuters trade crisp notes for paper-wrapped breakfast.",
        bg: makeSvgScene("#24120c", "#5c250e", "#120906", "#fb923c",
          `<circle cx="520" cy="390" r="180" fill="#f97316" opacity="0.26"/>
           <circle cx="520" cy="390" r="70" fill="#fde047" opacity="0.35"/>`),
        pins: []
      },
      {
        id: "l3", chapter: "Beat 3 / 3", time: "00:30 – 00:45", title: "Ferry Horn Across Marina",
        ambient: "Soft Rain", mood: "rain",
        quote: "By the time the ferry horn echoes across Marina, the whole city is singing.",
        body: "Glass towers catch the first gold of sunrise, and a 60-second voice memo captures a morning no static gallery could hold.",
        bg: makeSvgScene("#102030", "#1f4e5f", "#09131d", "#38bdf8",
          `<rect x="220" y="220" width="90" height="420" fill="#0f172a" opacity="0.7"/>
           <rect x="340" y="160" width="120" height="480" fill="#1e293b" opacity="0.75"/>
           <rect x="490" y="260" width="100" height="380" fill="#0f172a" opacity="0.7"/>
           <circle cx="840" cy="240" r="95" fill="#fbbf24" opacity="0.35"/>`),
        pins: []
      }
    ]
  },

  lisbon: {
    slug: "/zine/lisbon-blue-hour",
    place: "Cais do Sodré, Lisbon",
    title: "Blue Hour, Before the City Wakes",
    byline: "Fictional sample story · an imagined moment",
    beats: [
      { id: "li1", chapter: "Beat 1 / 3", time: "00:00 – 00:16", title: "The River Holds the Last Light", ambient: "Night Drone", mood: "night", quote: "The Tagus kept a thin line of blue after the sky had gone dark.", body: "At the water's edge, a bicycle bell crossed the hush. One ferry moved slowly through the fading light.", bg: "linear-gradient(145deg, #10233b, #315976 55%, #091522)", pins: [] },
      { id: "li2", chapter: "Beat 2 / 3", time: "00:16 – 00:32", title: "A Window Opens Above the Street", ambient: "Warm Café", mood: "cafe", quote: "A lamp came on behind a tiled window, then another, then another.", body: "The evening settled into small sounds: a chair across stone, a kettle, a conversation drifting down from an open balcony.", bg: "linear-gradient(145deg, #261b1b, #634039 55%, #120f16)", pins: [] },
      { id: "li3", chapter: "Beat 3 / 3", time: "00:32 – 00:48", title: "The Walk Home", ambient: "Soft Rain", mood: "rain", quote: "I kept the voice memo because the quiet felt like part of the view.", body: "This imagined postcard holds the last light, a few city sounds, and the pause between one place and the next.", bg: "linear-gradient(145deg, #17182a, #47304a 55%, #090c18)", pins: [] }
    ]
  },
  newyork: {
    slug: "/zine/new-york-first-train",
    place: "Lower Manhattan, New York",
    title: "First Train, First Coffee",
    byline: "Fictional sample story · an imagined moment",
    beats: [
      { id: "ny1", chapter: "Beat 1 / 3", time: "00:00 – 00:15", title: "A Platform Before Rush Hour", ambient: "Night Drone", mood: "night", quote: "Before the platform filled, every arriving train sounded like weather.", body: "A paper cup warmed one hand. Fluorescent light blurred against the tunnel as a low rumble grew closer.", bg: "linear-gradient(145deg, #101725, #364255 55%, #090d16)", pins: [] },
      { id: "ny2", chapter: "Beat 2 / 3", time: "00:15 – 00:30", title: "Steam on the Corner", ambient: "Warm Café", mood: "cafe", quote: "The coffee cart was open; the block was still deciding to wake up.", body: "A lid clicked into place. A delivery truck passed. The first sunlight found the upper windows while the sidewalk stayed cool.", bg: "linear-gradient(145deg, #25201c, #715036 55%, #111019)", pins: [] },
      { id: "ny3", chapter: "Beat 3 / 3", time: "00:30 – 00:45", title: "A Minute Kept for Later", ambient: "Soft Rain", mood: "rain", quote: "I recorded the quiet before the day became a list of places to be.", body: "This fictional sample is a small audio postcard: the train, the coffee cart, and a city at the edge of morning.", bg: "linear-gradient(145deg, #122333, #355465 55%, #0a111c)", pins: [] }
    ]
  },

};

let currentZine = JSON.parse(JSON.stringify(ZINE_LIBRARY.kyoto));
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
  if (ambientGain && audioCtx) ambientGain.gain.linearRampToValueAtTime(0.0001, audioCtx.currentTime + 0.3);
}

function renderZine() {
  document.getElementById("storySlug").textContent = currentZine.place || "EchoZine story";
  document.getElementById("storyTitle").textContent = currentZine.title;
  document.getElementById("storyByline").textContent = currentZine.byline || "Created in EchoZine Studio";
  const narration = document.getElementById("storyNarration");
  if (currentZine.narrationUrl) { narration.src = currentZine.narrationUrl; narration.hidden = false; }
  else { narration.pause(); narration.removeAttribute("src"); narration.hidden = true; }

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

  document.getElementById("sceneArt").style.backgroundImage = beat.bg;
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
    btn.innerHTML = `<span>🎙️</span><strong>${escapeHtml(pin.author)}:</strong> <span>${escapeHtml(pin.note)}</span>`;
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
    }
  };
  window.speechSynthesis.speak(utter);
}

function setPlaying(playing) {
  isPlaying = playing;
  document.getElementById("btnPlayPause").textContent = playing ? "⏸ Pause" : "▶ Auto-Play";
  document.getElementById("waveform").classList.toggle("active", playing);
  if (playing) {
    if (!soundEnabled) toggleSound(true);
    speakBeat(activeBeatIdx);
  } else if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

function toggleSound(forceState) {
  soundEnabled = typeof forceState === "boolean" ? forceState : !soundEnabled;
  document.getElementById("btnSoundToggle").textContent = soundEnabled ? "🔊 Sound On" : "🔇 Sound Off";
  if (soundEnabled) playAmbientMood(currentZine.beats[activeBeatIdx].mood);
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
}

document.getElementById("pinsLayer").addEventListener("click", (e) => {
  const rect = e.currentTarget.getBoundingClientRect();
  const x = Math.max(12, Math.min(88, ((e.clientX - rect.left) / rect.width) * 100));
  const y = Math.max(14, Math.min(86, ((e.clientY - rect.top) / rect.height) * 100));
  openPinModal(x, y);
});

document.getElementById("btnAddPin").addEventListener("click", () => openPinModal(50, 48));
document.getElementById("btnCancelPin").addEventListener("click", () => document.getElementById("pinModal").classList.add("hidden"));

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
  }
  currentZine.beats[activeBeatIdx].pins.push(pin);
  renderPins(currentZine.beats[activeBeatIdx]);
  document.getElementById("pinModal").classList.add("hidden");
});

// Switch between curated zines
document.getElementById("zineSwitcher").addEventListener("change", (e) => {
  setPlaying(false);
  currentZine = JSON.parse(JSON.stringify(ZINE_LIBRARY[e.target.value]));
  renderZine();
  switchView("reader");
});

document.getElementById("btnEnterSound").addEventListener("click", () => {
  document.getElementById("coverOverlay").classList.add("hidden");
  toggleSound(true);
  setPlaying(true);
});
document.getElementById("btnEnterSilent").addEventListener("click", () => {
  document.getElementById("coverOverlay").classList.add("hidden");
});
document.getElementById("btnSoundToggle").addEventListener("click", () => toggleSound());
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

// Studio
document.querySelectorAll("#moodPills .pill").forEach(pill => {
  pill.addEventListener("click", () => {
    document.querySelectorAll("#moodPills .pill").forEach(p => p.classList.remove("active"));
    pill.classList.add("active");
    selectedMood = pill.dataset.mood;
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
});

document.getElementById("btnLoadSamplePack").addEventListener("click", () => {
  document.getElementById("studioTitle").value = "Midnight Rain in Kyoto";
  document.getElementById("studioPlace").value = "A fictional Kyoto night";
  document.getElementById("studioTranscript").value =
    "Illustrative demo story, not a recorded interview: Rain turns the platform lights into long reflections. The last train pulls away, the track hum fades, and the city settles into the dark.";
  studioPhotos = [];
  studioImageData = [];
  document.getElementById("photoPreviewStrip").innerHTML = "";
  document.getElementById("photoUploadLabel").textContent = "Demo story loaded; add your own photos";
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
          button.textContent = "Narration too long to publish · record a shorter clip";
        } else {
          button.textContent = "✓ Narration recorded · record again";
        }
      } catch {
        studioRecordingData = null;
        button.textContent = "Narration ready for this session";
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

  steps.forEach((step, i) => {
    setTimeout(() => {
      if (i > 0) { steps[i - 1].classList.remove("running"); steps[i - 1].classList.add("done"); }
      step.classList.add("running");
    }, i * 550);
  });

  setTimeout(() => {
    steps[steps.length - 1].classList.remove("running");
    steps[steps.length - 1].classList.add("done");

    const title = document.getElementById("studioTitle").value.trim() || "Untitled Living Zine";
    const sentences = document.getElementById("studioTranscript").value.split(/(?<=[.!?])\s+/).filter(Boolean);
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
      beats: sentences.map((s, idx) => ({
        id: `gen-${idx}`,
        chapter: `Beat ${idx + 1} / ${sentences.length}`,
        time: `00:${String(idx * 12).padStart(2, "0")} – 00:${String((idx + 1) * 12).padStart(2, "0")}`,
        title: `Chapter ${idx + 1}`,
        ambient: selectedMood === "rain" ? "Soft Rain" : selectedMood === "cafe" ? "Warm Café" : "Night Drone",
        mood: selectedMood,
        quote: s,
        body: "A local preview beat arranged from the story text you provided.",
        bg: studioPhotos[idx] || palettes[idx % palettes.length],
        imageData: studioImageData[idx] || null,
        pins: []
      }))
    };

    document.getElementById("resultSummary").textContent =
      `Created a ${currentZine.beats.length}-scene preview for "${title}". Sign in to publish it with a shareable link.`;
    resultBox.classList.remove("hidden");
  }, steps.length * 550 + 350);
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
