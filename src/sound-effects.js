// Sound effects made in the browser with the Web Audio API: no recordings, no licences.
//
// Gunshots (a crack, a thump and a rolling echo), a dry click, reload clacks, tin cans pinging,
// bullets kicking up dirt, now and then a ricochet whining away, a hawk's scream in the movie
// style for the scavenger birds, a rattlesnake's rattle, a rusty hinge, his body hitting the
// ground, a heartbeat when he is close to passing out, and cloth tearing for a bandage.
//
// Sounds placed in the world fade and lose their highs with distance and pan left or right from
// the listener's heading. The context starts on the first click or key press (browsers require one).

const SPEED_OF_SOUND = 343;

export function createSoundEffects() {
  let context = null;
  let master = null;
  let noise = null;
  let echo = null;
  let visible = true;
  const listener = { x: 0, y: 0, z: 0, yaw: 0 };
  const cache = new Map();

  function unlock() {
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Audio) return;
    try {
      if (!context) {
        context = new Audio();
        master = context.createGain();
        master.gain.value = visible ? 0.8 : 0;
        const compression = context.createDynamicsCompressor();
        compression.threshold.value = -14;
        compression.ratio.value = 6;
        master.connect(compression).connect(context.destination);
        // A shared echo off distant hills: a long delay with a darkening feedback loop.
        echo = context.createDelay(2);
        echo.delayTime.value = 0.42;
        const feedback = context.createGain();
        feedback.gain.value = 0.32;
        const dark = context.createBiquadFilter();
        dark.type = 'lowpass';
        dark.frequency.value = 1400;
        echo.connect(dark).connect(feedback).connect(echo);
        const wet = context.createGain();
        wet.gain.value = 0.5;
        dark.connect(wet).connect(master);
        const length = context.sampleRate * 2;
        noise = context.createBuffer(1, length, context.sampleRate);
        const data = noise.getChannelData(0);
        for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      }
      if (context.state !== 'running') context.resume().catch(() => {});
    } catch {
      context = null;
    }
  }

  const ready = () => context && context.state === 'running' && visible;

  // A chain for one sound: distance gain, air absorption and pan. Returns its input node and
  // the delay before it is heard (sound takes time to arrive from far away).
  function place(position, { reference = 8, echoSend = 0 } = {}) {
    const gain = context.createGain();
    const air = context.createBiquadFilter();
    air.type = 'lowpass';
    const pan = context.createStereoPanner();
    let distance = 0;
    if (position) {
      const dx = position.x - listener.x;
      const dz = position.z - listener.z;
      distance = Math.hypot(dx, dz, (position.y ?? listener.y) - listener.y);
      // Right of the heading is positive. The listener faces -z when yaw is 0.
      const side = (dx * Math.cos(listener.yaw) - dz * Math.sin(listener.yaw)) / Math.max(1, Math.hypot(dx, dz));
      pan.pan.value = Math.max(-1, Math.min(1, side * 0.85));
    }
    gain.gain.value = reference / (reference + distance);
    air.frequency.value = 18000 / (1 + distance / 120);
    gain.connect(air).connect(pan).connect(master);
    if (echoSend) {
      const send = context.createGain();
      send.gain.value = echoSend;
      pan.connect(send).connect(echo);
    }
    return { input: gain, delay: Math.min(1.5, distance / SPEED_OF_SOUND), distance };
  }

  function noiseSource(start, duration) {
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    source.start(start, Math.random() * 1.5);
    source.stop(start + duration);
    return source;
  }
  // An envelope: rise to `peak` in `attack` seconds, then fall exponentially with `decay`.
  function envelope(start, peak, attack, decay, length) {
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + attack);
    gain.gain.setTargetAtTime(0.0001, start + attack, decay);
    gain.gain.setValueAtTime(0, start + length);
    return gain;
  }
  function filter(type, frequency, q = 0.7) {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    return node;
  }

  function gunshot(out, start, rifle) {
    const scale = rifle ? 1.25 : 1;
    // The crack: bright noise, very short.
    noiseSource(start, 0.12).connect(filter('highpass', rifle ? 1200 : 900)).connect(envelope(start, 1.0 * scale, 0.002, 0.018, 0.12)).connect(out);
    // The body of the blast: darker noise falling in pitch.
    const body = filter('lowpass', rifle ? 2600 : 3400);
    body.frequency.setTargetAtTime(500, start + 0.01, 0.06);
    noiseSource(start, 0.6).connect(body).connect(envelope(start, 0.9 * scale, 0.003, rifle ? 0.09 : 0.06, 0.6)).connect(out);
    // The thump in the chest.
    const thump = context.createOscillator();
    thump.frequency.setValueAtTime(rifle ? 110 : 150, start);
    thump.frequency.exponentialRampToValueAtTime(38, start + 0.18);
    thump.connect(envelope(start, 0.8 * scale, 0.003, 0.06, 0.4)).connect(out);
    thump.start(start);
    thump.stop(start + 0.4);
    // The report rolling away across open ground.
    noiseSource(start + 0.03, 1.8).connect(filter('bandpass', rifle ? 380 : 480, 0.6)).connect(envelope(start + 0.03, 0.35 * scale, 0.04, rifle ? 0.45 : 0.32, 1.8)).connect(out);
  }

  function click(out, start, frequency = 2400, level = 0.35) {
    noiseSource(start, 0.03).connect(filter('bandpass', frequency, 3)).connect(envelope(start, level, 0.001, 0.008, 0.03)).connect(out);
    const tick = context.createOscillator();
    tick.type = 'square';
    tick.frequency.value = frequency * 0.4;
    tick.connect(envelope(start, level * 0.15, 0.001, 0.006, 0.03)).connect(out);
    tick.start(start);
    tick.stop(start + 0.03);
  }

  function can(out, start) {
    const pitch = 0.88 + Math.random() * 0.24;
    for (const [frequency, level, decay] of [[1730, 0.3, 0.12], [2650, 0.22, 0.09], [3920, 0.16, 0.07], [5230, 0.1, 0.05], [890, 0.12, 0.05]]) {
      const partial = context.createOscillator();
      partial.frequency.value = frequency * pitch;
      partial.connect(envelope(start, level, 0.001, decay, 0.6)).connect(out);
      partial.start(start);
      partial.stop(start + 0.6);
    }
    noiseSource(start, 0.05).connect(filter('highpass', 3000)).connect(envelope(start, 0.4, 0.001, 0.01, 0.05)).connect(out);
  }

  // A rusty hinge forced open: a few stuttering creaks, then the lid or door knocking to a stop.
  function hinge(out, start) {
    const length = 0.45 + Math.random() * 0.2;
    const voice = context.createOscillator();
    voice.type = 'sawtooth';
    const pitch = 260 + Math.random() * 120;
    voice.frequency.setValueAtTime(pitch, start);
    voice.frequency.linearRampToValueAtTime(pitch * 1.6, start + length * 0.6);
    voice.frequency.linearRampToValueAtTime(pitch * 1.2, start + length);
    // Stick-slip: the creak stutters at about 30 per second.
    const stutter = context.createOscillator();
    stutter.type = 'square';
    stutter.frequency.value = 26 + Math.random() * 10;
    const gate = context.createGain();
    gate.gain.value = 0.5;
    const depth = context.createGain();
    depth.gain.value = 0.5;
    stutter.connect(depth).connect(gate.gain);
    voice.connect(filter('bandpass', 1400, 4)).connect(gate).connect(envelope(start, 0.22, 0.03, length * 0.5, length)).connect(out);
    for (const oscillator of [voice, stutter]) {
      oscillator.start(start);
      oscillator.stop(start + length);
    }
    const knock = start + length - 0.03;
    noiseSource(knock, 0.2).connect(filter('lowpass', 500)).connect(envelope(knock, 0.4, 0.002, 0.06, 0.2)).connect(out);
    click(out, knock, 900, 0.25);
  }

  function dirt(out, start) {
    noiseSource(start, 0.25).connect(filter('lowpass', 900)).connect(envelope(start, 0.35, 0.002, 0.05, 0.25)).connect(out);
    noiseSource(start + 0.02, 0.3).connect(filter('bandpass', 2500, 0.8)).connect(envelope(start + 0.02, 0.08, 0.01, 0.08, 0.3)).connect(out);
  }

  // The movie hawk: a harsh, rasping "kee-eeee-arr" that swoops up, then falls away.
  function hawk(out, start) {
    const length = 1.5 + Math.random() * 0.5;
    const base = 2100 + Math.random() * 400;
    const voice = context.createOscillator();
    voice.type = 'sawtooth';
    voice.frequency.setValueAtTime(base * 0.8, start);
    voice.frequency.exponentialRampToValueAtTime(base * 1.25, start + 0.12);
    voice.frequency.setValueAtTime(base * 1.25, start + 0.3);
    voice.frequency.exponentialRampToValueAtTime(base * 0.62, start + length);
    // Rasp: a fast wobble in pitch and a rough flutter in loudness.
    const wobble = context.createOscillator();
    wobble.frequency.value = 38;
    const wobbleDepth = context.createGain();
    wobbleDepth.gain.value = base * 0.035;
    wobble.connect(wobbleDepth).connect(voice.frequency);
    const flutter = context.createOscillator();
    flutter.frequency.value = 71;
    const flutterDepth = context.createGain();
    flutterDepth.gain.value = 0.45;
    const rough = context.createGain();
    rough.gain.value = 0.55;
    flutter.connect(flutterDepth).connect(rough.gain);
    const shape = envelope(start, 0.3, 0.06, length * 0.45, length + 0.1);
    voice.connect(filter('bandpass', base * 1.3, 1.4)).connect(rough).connect(shape).connect(out);
    // Breath in the voice.
    noiseSource(start, length).connect(filter('bandpass', base * 1.4, 2.5)).connect(envelope(start, 0.12, 0.08, length * 0.4, length)).connect(out);
    for (const node of [voice, wobble, flutter]) {
      node.start(start);
      node.stop(start + length + 0.1);
    }
  }

  // A rattlesnake: a dry buzz of rapid clicks, slowing a little as it fades.
  function rattleBuffer(variant) {
    const key = `rattle-${variant}`;
    if (cache.has(key)) return cache.get(key);
    const seconds = 2.2 + variant * 0.8;
    const rate = context.sampleRate;
    const buffer = context.createBuffer(1, Math.floor(seconds * rate), rate);
    const data = buffer.getChannelData(0);
    let phase = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / rate;
      const speed = 58 - 14 * (t / seconds) + 3 * Math.sin(t * 7.3 + variant);
      phase += speed / rate;
      const within = phase % 1;
      const click = within < 0.3 ? Math.sin(within / 0.3 * Math.PI) ** 2 : 0;
      const swell = Math.min(1, t / 0.25) * Math.min(1, (seconds - t) / 0.6);
      data[i] = (Math.random() * 2 - 1) * click * swell;
    }
    cache.set(key, buffer);
    return buffer;
  }
  function rattle(out, start) {
    const source = context.createBufferSource();
    source.buffer = rattleBuffer(Math.floor(Math.random() * 2));
    source.playbackRate.value = 0.92 + Math.random() * 0.16;
    source.connect(filter('highpass', 3200)).connect(filter('peaking', 7500, 1)).connect(envelope(start, 0.5, 0.01, 10, 4)).connect(out);
    source.start(start);
  }

  // A ricochet: the bullet skipping off a stone and whining away. A falling, slightly wobbling
  // tone (the bullet tumbles) through a few resonances, after a short tick of impact.
  function ricochet(out, start) {
    const length = 0.35 + Math.random() * 0.3;
    const pitch = 1700 + Math.random() * 1300;
    const voice = context.createOscillator();
    voice.type = 'sawtooth';
    voice.frequency.setValueAtTime(pitch, start);
    voice.frequency.exponentialRampToValueAtTime(pitch * (0.35 + Math.random() * 0.15), start + length);
    const wobble = context.createOscillator();
    wobble.frequency.value = 18 + Math.random() * 14;
    const depth = context.createGain();
    depth.gain.value = pitch * 0.025;
    wobble.connect(depth).connect(voice.frequency);
    const shape = envelope(start, 0.32, 0.008, length * 0.45, length + 0.05);
    for (const [frequency, q, level] of [[1, 6, 1], [2, 8, 0.4]]) {
      const resonance = filter('bandpass', pitch * frequency * 0.8, q);
      resonance.frequency.exponentialRampToValueAtTime(pitch * frequency * 0.3, start + length);
      const amount = context.createGain();
      amount.gain.value = level;
      voice.connect(resonance).connect(amount).connect(shape);
    }
    shape.connect(out);
    noiseSource(start, 0.05).connect(filter('bandpass', 3500, 1.5)).connect(envelope(start, 0.3, 0.002, 0.015, 0.05)).connect(out);
    for (const oscillator of [voice, wobble]) {
      oscillator.start(start);
      oscillator.stop(start + length + 0.06);
    }
  }

  // His body hitting the ground from a fall: a heavy low thump with grit, and a sharp breath out.
  function thud(out, start, { level = 1 } = {}) {
    const body = context.createOscillator();
    body.frequency.setValueAtTime(95, start);
    body.frequency.exponentialRampToValueAtTime(42, start + 0.16);
    body.connect(envelope(start, 0.9 * level, 0.004, 0.07, 0.35)).connect(out);
    body.start(start);
    body.stop(start + 0.35);
    noiseSource(start, 0.3).connect(filter('lowpass', 700)).connect(envelope(start, 0.5 * level, 0.003, 0.06, 0.3)).connect(out);
    const breath = start + 0.07;
    noiseSource(breath, 0.35).connect(filter('bandpass', 1100, 1.2)).connect(envelope(breath, 0.12 * level, 0.02, 0.09, 0.35)).connect(out);
  }

  // A heartbeat, heard from inside: lub-dub, low and muffled.
  function heartbeat(out, start, { level = 1 } = {}) {
    for (const [at, pitch, peak] of [[0, 62, 0.7], [0.16, 52, 0.45]]) {
      const beat = context.createOscillator();
      beat.frequency.setValueAtTime(pitch, start + at);
      beat.frequency.exponentialRampToValueAtTime(pitch * 0.6, start + at + 0.12);
      beat.connect(filter('lowpass', 160)).connect(envelope(start + at, peak * level, 0.012, 0.045, 0.22)).connect(out);
      beat.start(start + at);
      beat.stop(start + at + 0.22);
    }
  }

  // A strip of cloth torn off the roll.
  function tear(out, start) {
    const length = 0.28 + Math.random() * 0.1;
    const rip = filter('bandpass', 2200, 1.5);
    rip.frequency.setValueAtTime(2200, start);
    rip.frequency.linearRampToValueAtTime(3400, start + length);
    const gate = context.createGain();
    gate.gain.value = 0.6;
    const flutter = context.createOscillator();
    flutter.type = 'square';
    flutter.frequency.value = 55;
    const depth = context.createGain();
    depth.gain.value = 0.4;
    flutter.connect(depth).connect(gate.gain);
    flutter.start(start);
    flutter.stop(start + length);
    noiseSource(start, length).connect(rip).connect(gate).connect(envelope(start, 0.3, 0.01, length * 0.6, length)).connect(out);
  }

  const SOUNDS = {
    pistol: (out, start) => gunshot(out, start, false),
    rifle: (out, start) => gunshot(out, start, true),
    empty: (out, start) => click(out, start, 3200, 0.25),
    'reload-out': (out, start) => click(out, start, 1800, 0.4),
    'reload-in': (out, start) => { click(out, start, 1500, 0.5); click(out, start + 0.09, 2600, 0.3); },
    can: can,
    dirt: dirt,
    hawk: hawk,
    rattle: rattle,
    ricochet: ricochet,
    hinge: hinge,
    thud: thud,
    heartbeat: heartbeat,
    tear: tear,
  };
  const PLACEMENT = {
    pistol: { reference: 25, echoSend: 0.35 }, rifle: { reference: 35, echoSend: 0.45 },
    hawk: { reference: 60, echoSend: 0.25 }, rattle: { reference: 3 }, ricochet: { reference: 15, echoSend: 0.2 }, hinge: { reference: 4 },
    can: { reference: 10 }, dirt: { reference: 6 },
  };

  return {
    unlock,
    setVisible(value) {
      if (visible === value) return;
      visible = value;
      if (master) master.gain.setTargetAtTime(value ? 0.8 : 0, context.currentTime, 0.05);
    },
    // Where the ears are: a world position and the heading the player looks along.
    setListener(x, y, z, yaw) {
      Object.assign(listener, { x, y, z, yaw });
    },
    // Plays a sound by name, at a world position (or null for one heard from his own hands).
    play(name, position = null, options = {}) {
      if (!ready() || !SOUNDS[name]) return;
      const placed = place(position, PLACEMENT[name]);
      if (placed.distance > 900) return;
      SOUNDS[name](placed.input, context.currentTime + placed.delay + (options.delay ?? 0), options);
    },
  };
}
