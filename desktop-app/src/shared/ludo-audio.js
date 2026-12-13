/**
 * Módulo de Audio y Música Ambiental para LUDO LINK
 * - Playlist en bucle con pausa de 2 segundos entre pistas.
 * - Mute independiente solo para la música de fondo con fundido suave.
 * - Efectos de sonido balanceados + golpe seco sintetizado al capturar fichas.
 */
window.LudoAudio = (() => {
  const PLAYLIST = [
    '../shared/sounds/Royal_Street_Afternoon.mp3',
    '../shared/sounds/Checkmate_on_Ivory.mp3',
    '../shared/sounds/The_Dealer_s_Gambit.mp3'
  ];

  const SFX_PATHS = {
    dice: '../shared/sounds/dado.mp3',
    piece: '../shared/sounds/ficha.mp3',
    fanfare: '../shared/sounds/fanfarria.mp3'
  };

  // Volúmenes calibrados: música ambiental suave y efectos claros por encima
  const MUSIC_VOLUME = 0.16;
  const DICE_VOLUME = 0.68;
  const PIECE_VOLUME = 0.68;
  const FANFARE_VOLUME = 0.78;
  const GAP_BETWEEN_TRACKS_MS = 2000;

  let trackIndex = 0;
  let isMuted = localStorage.getItem('ludo-music-muted') === 'true';
  let isSessionActive = false;
  let isMatchFinished = false;
  let gapTimer = null;
  let fadeInterval = null;
  let audioCtx = null;

  // Reproductor principal de música de fondo
  const bgm = new Audio();
  bgm.preload = 'auto';
  bgm.volume = 0;

  // Precarga de efectos cortos
  const sfxDice = new Audio(SFX_PATHS.dice);
  sfxDice.preload = 'auto';
  sfxDice.volume = DICE_VOLUME;

  const sfxPiece = new Audio(SFX_PATHS.piece);
  sfxPiece.preload = 'auto';
  sfxPiece.volume = PIECE_VOLUME;

  const sfxFanfare = new Audio(SFX_PATHS.fanfare);
  sfxFanfare.preload = 'auto';
  sfxFanfare.volume = FANFARE_VOLUME;

  function clearGapTimer() {
    if (gapTimer) {
      clearTimeout(gapTimer);
      gapTimer = null;
    }
  }

  function clearFade() {
    if (fadeInterval) {
      clearInterval(fadeInterval);
      fadeInterval = null;
    }
  }

  function fadeVolumeTo(targetVol, durationMs = 550, onComplete = null) {
    clearFade();
    const startVol = bgm.volume;
    const diff = targetVol - startVol;
    if (Math.abs(diff) < 0.005 || durationMs <= 0) {
      bgm.volume = Math.max(0, Math.min(1, targetVol));
      if (typeof onComplete === 'function') onComplete();
      return;
    }

    const stepMs = 30;
    const totalSteps = Math.max(1, Math.round(durationMs / stepMs));
    let currentStep = 0;

    fadeInterval = setInterval(() => {
      currentStep++;
      const progress = Math.min(1, currentStep / totalSteps);
      const nextVol = startVol + diff * progress;
      bgm.volume = Math.max(0, Math.min(1, nextVol));

      if (progress >= 1) {
        clearFade();
        if (typeof onComplete === 'function') onComplete();
      }
    }, stepMs);
  }

  function playTrackAtIndex(idx) {
    clearGapTimer();
    if (!isSessionActive || isMatchFinished || isMuted) return;

    trackIndex = idx % PLAYLIST.length;
    bgm.src = PLAYLIST[trackIndex];
    bgm.volume = 0;

    bgm.play()
      .then(() => {
        fadeVolumeTo(MUSIC_VOLUME, 700);
      })
      .catch(() => {
        // Si el navegador/ventana bloquea autoplay antes de un clic, se reintentará en la próxima interacción
      });
  }

  // Al terminar cada canción, espera exactamente 2 segundos y pasa a la siguiente en bucle
  bgm.addEventListener('ended', () => {
    clearGapTimer();
    if (!isSessionActive || isMatchFinished || isMuted) return;

    gapTimer = setTimeout(() => {
      playTrackAtIndex((trackIndex + 1) % PLAYLIST.length);
    }, GAP_BETWEEN_TRACKS_MS);
  });

  function startMusic() {
    isSessionActive = true;
    isMatchFinished = false;
    if (isMuted) return;

    if (!bgm.src) {
      playTrackAtIndex(0);
    } else if (bgm.paused && !gapTimer) {
      bgm.volume = 0;
      bgm.play()
        .then(() => fadeVolumeTo(MUSIC_VOLUME, 600))
        .catch(() => {});
    }
  }

  function resumeAfterVictory() {
    if (!isSessionActive) return;
    if (isMatchFinished) {
      isMatchFinished = false;
      if (!isMuted) {
        playTrackAtIndex((trackIndex + 1) % PLAYLIST.length);
      }
    }
  }

  function toggleMute() {
    isMuted = !isMuted;
    localStorage.setItem('ludo-music-muted', String(isMuted));

    if (isMuted) {
      clearGapTimer();
      fadeVolumeTo(0, 420, () => {
        bgm.pause();
      });
    } else if (isSessionActive && !isMatchFinished) {
      if (!bgm.src) {
        playTrackAtIndex(trackIndex);
      } else {
        bgm.volume = 0;
        bgm.play()
          .then(() => fadeVolumeTo(MUSIC_VOLUME, 550))
          .catch(() => {});
      }
    }

    return isMuted;
  }

  function stopAll() {
    isSessionActive = false;
    isMatchFinished = false;
    clearGapTimer();
    clearFade();
    bgm.pause();
    bgm.currentTime = 0;
    bgm.removeAttribute('src');
    trackIndex = 0;

    sfxFanfare.pause();
    sfxFanfare.currentTime = 0;
  }

  // Reproducción segura de efectos (siempre activos aunque la música esté muteada)
  function playAudioClip(baseAudio, volume) {
    try {
      const clip = baseAudio.cloneNode();
      clip.volume = volume;
      clip.play().catch(() => {});
    } catch {
      baseAudio.currentTime = 0;
      baseAudio.volume = volume;
      baseAudio.play().catch(() => {});
    }
  }

  function playDice() {
    playAudioClip(sfxDice, DICE_VOLUME);
  }

  function playMove() {
    playAudioClip(sfxPiece, PIECE_VOLUME);
  }

  // Golpe seco y sutil sintetizado (estilo ficha de ajedrez/parchís tocando otra)
  function playCapture() {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!audioCtx) audioCtx = new AudioContextClass();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const now = audioCtx.currentTime;

      // 1. Cuerpo corto del impacto de madera/acrílico
      const osc = audioCtx.createOscillator();
      const oscGain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(245, now);
      osc.frequency.exponentialRampToValueAtTime(88, now + 0.11);

      oscGain.gain.setValueAtTime(0.32, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

      osc.connect(oscGain);
      oscGain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.14);

      // 2. Transitorio seco inicial muy sutil
      const bufferSize = Math.floor(audioCtx.sampleRate * 0.02);
      const noiseBuffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
      }

      const noise = audioCtx.createBufferSource();
      noise.buffer = noiseBuffer;

      const filter = audioCtx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1350, now);
      filter.Q.setValueAtTime(2.5, now);

      const noiseGain = audioCtx.createGain();
      noiseGain.gain.setValueAtTime(0.16, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.02);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(audioCtx.destination);
      noise.start(now);
    } catch {
      // Ignorar si el contexto de audio aún no está disponible
    }
  }

  // Al ganar: apaga por completo la música de fondo y dispara la fanfarria
  function playVictory() {
    isMatchFinished = true;
    clearGapTimer();

    fadeVolumeTo(0, 480, () => {
      bgm.pause();
    });

    sfxFanfare.currentTime = 0;
    sfxFanfare.volume = FANFARE_VOLUME;
    sfxFanfare.play().catch(() => {});
  }

  return {
    startMusic,
    resumeAfterVictory,
    toggleMute,
    isMusicMuted: () => isMuted,
    stopAll,
    playDice,
    playMove,
    playCapture,
    playVictory
  };
})();