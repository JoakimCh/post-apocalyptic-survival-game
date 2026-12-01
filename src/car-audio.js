const REFERENCE_RPM = 1200;

function makeEngineLoop(context) {
  const buffer = context.createBuffer(1, Math.round(context.sampleRate * 1.2), context.sampleRate);
  const samples = buffer.getChannelData(0);
  const strengths = [1, 0.83, 0.94, 0.87];
  for (let i = 0; i < samples.length; i++) {
    const t = i / samples.length;
    const firing = t * 48;
    const phase = firing % 1;
    const valve = t * Math.PI * 2;
    const pulse = Math.sin(2 * Math.PI * phase) * Math.exp(-5 * phase) +
      0.32 * Math.sin(4 * Math.PI * phase) * Math.exp(-9 * phase);
    samples[i] = 0.68 * strengths[Math.floor(firing) % 4] * pulse +
      0.075 * Math.sin(12 * valve) + 0.085 * Math.sin(24 * valve) +
      0.045 * Math.sin(193 * valve) * (0.65 + 0.35 * Math.sin(48 * valve));
  }
  return buffer;
}

function makeRoadLoop(context) {
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  const samples = buffer.getChannelData(0);
  let state = 183424;
  let low = 0;
  for (let i = 0; i < samples.length; i++) {
    state = (Math.imul(1664525, state) + 1013904223) | 0;
    const white = state / 2147483648;
    low = low * 0.82 + white * 0.18;
    samples[i] = white * 0.40 + low * 0.60;
  }
  return buffer;
}

export function createCarAudio() {
  let context;
  let master;
  let engine;
  let engineGain;
  let engineFilter;
  let road;
  let roadGain;
  let roadFilter;
  let active = false;
  let muted = false;
  let visible = true;

  function unlock() {
    const Audio = globalThis.AudioContext;
    if (!Audio) return;
    try {
      if (!context) {
        const audio = new Audio();
        master = audio.createGain();
        master.gain.value = 0;
        const compression = audio.createDynamicsCompressor();
        compression.threshold.value = -18;
        master.connect(compression).connect(audio.destination);

        engine = audio.createBufferSource();
        engine.buffer = makeEngineLoop(audio);
        engine.loop = true;
        engineFilter = audio.createBiquadFilter();
        engineFilter.type = 'lowpass';
        engineFilter.frequency.value = 310;
        engineGain = audio.createGain();
        engineGain.gain.value = 0.18;
        engine.connect(engineFilter).connect(engineGain).connect(master);
        engine.start();

        road = audio.createBufferSource();
        road.buffer = makeRoadLoop(audio);
        road.loop = true;
        roadFilter = audio.createBiquadFilter();
        roadFilter.type = 'bandpass';
        roadFilter.frequency.value = 440;
        roadFilter.Q.value = 0.70;
        roadGain = audio.createGain();
        roadGain.gain.value = 0;
        road.connect(roadFilter).connect(roadGain).connect(master);
        road.start();
        context = audio;
      }
      if (context.state !== 'running') context.resume().catch(() => {});
    } catch {
      // Driving remains available on browsers that cannot start audio.
    }
  }

  function updateMaster() {
    if (context) master.gain.setTargetAtTime(active && visible && !muted ? 0.55 : 0, context.currentTime, 0.065);
  }

  return {
    unlock,
    setDriving(value) {
      active = value;
      updateMaster();
    },
    setVisible(value) {
      visible = value;
      updateMaster();
    },
    toggleMute() {
      muted = !muted;
      if (!muted) unlock();
      updateMaster();
      return muted;
    },
    update({ rpm, load }, speed, loose, slide) {
      if (!active || muted || !visible || !context || context.state !== 'running') return;
      const now = context.currentTime;
      const motion = Math.min(1, speed / 25);
      const tireMotion = motion ** 0.8;
      engine.playbackRate.setTargetAtTime(rpm / REFERENCE_RPM, now, 0.055);
      engineFilter.frequency.setTargetAtTime(260 + rpm * 0.16 + load * 980, now, 0.08);
      engineGain.gain.setTargetAtTime(0.16 + 0.13 * motion + 0.32 * load, now, 0.08);
      road.playbackRate.setTargetAtTime(0.70 + tireMotion * 0.55, now, 0.14);
      roadFilter.frequency.setTargetAtTime(320 + 470 * tireMotion + 280 * slide, now, 0.12);
      roadGain.gain.setTargetAtTime(tireMotion * (0.075 + 0.11 * loose + 0.13 * slide), now, 0.11);
    },
  };
}
