/* Engine sound.
   A real recorded loop (Kenney Starter Kit Racing, CC0) played at a rate taken
   from the firing frequency, plus two detuned copies, three harmonics on top,
   exhaust and intake noise, a master lowpass that opens with throttle, tyre and
   wind layers, and a cut in the pull on every gear change. Nothing here is a
   single oscillator pretending to be an engine. */
const LOOP_FIRING = 27.5;      // fundamental of the recorded loop, in Hz

export function createAudio(){
  let ctx = null, master = null, ready = false, failed = false;
  let engineGain = null, lowpass = null;
  const srcs = [], oscs = [];
  let exhaust = null, exhaustGain = null, intake = null, intakeGain = null;
  let tyre = null, tyreGain = null, tyreBand = null;
  let wind = null, windGain = null;
  let noiseBuf = null, engineBuf = null, skidBuf = null, impactBuf = null;
  let muted = false;

  function noise(){
    const n = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return n;
  }
  function src(buf, loop = true){
    const s = ctx.createBufferSource();
    s.buffer = buf; s.loop = loop;
    return s;
  }

  async function init(){
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    noiseBuf = noise();

    try {
      const get = async (u) => {
        const r = await fetch(u);
        return await ctx.decodeAudioData(await r.arrayBuffer());
      };
      engineBuf = await get('./audio/engine.ogg');
      skidBuf = await get('./audio/skid.ogg');
      impactBuf = await get('./audio/impact.ogg');
    } catch (e) { failed = true; }

    /* engine bus: recorded loop through a lowpass that opens with throttle */
    lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass'; lowpass.frequency.value = 400; lowpass.Q.value = 0.7;
    engineGain = ctx.createGain(); engineGain.gain.value = 0.0;
    lowpass.connect(engineGain).connect(master);

    if (engineBuf){
      for (const det of [-0.02, 0, 0.02]){
        const s = src(engineBuf);
        s.playbackRate.value = 1 + det;
        s.loop = true;
        const g = ctx.createGain(); g.gain.value = det === 0 ? 0.8 : 0.45;
        s.connect(g).connect(lowpass);
        s.start();
        srcs.push({ node: s, det });
      }
    }
    /* three harmonics for the top end */
    for (const [mult, gain] of [[2, 0.05], [3, 0.035], [5, 0.018]]){
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      const g = ctx.createGain(); g.gain.value = gain;
      o.connect(g).connect(lowpass); o.start();
      oscs.push({ node: o, mult });
    }
    /* exhaust resonance: noise through two bandpasses */
    exhaust = src(noiseBuf);
    const bp1 = ctx.createBiquadFilter(); bp1.type = 'bandpass'; bp1.frequency.value = 180; bp1.Q.value = 4;
    const bp2 = ctx.createBiquadFilter(); bp2.type = 'bandpass'; bp2.frequency.value = 380; bp2.Q.value = 5;
    exhaustGain = ctx.createGain(); exhaustGain.gain.value = 0;
    exhaust.connect(bp1).connect(bp2).connect(exhaustGain).connect(master);
    exhaust.start();
    /* intake: dull noise, only under load */
    intake = src(noiseBuf);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1200;
    intakeGain = ctx.createGain(); intakeGain.gain.value = 0;
    intake.connect(lp).connect(intakeGain).connect(master);
    intake.start();
    /* tyres: bandpassed noise driven by slip */
    tyre = src(noiseBuf);
    tyreBand = ctx.createBiquadFilter(); tyreBand.type = 'bandpass'; tyreBand.frequency.value = 1400; tyreBand.Q.value = 1.2;
    tyreGain = ctx.createGain(); tyreGain.gain.value = 0;
    tyre.connect(tyreBand).connect(tyreGain).connect(master);
    tyre.start();
    /* wind: pink-ish noise, speed squared */
    wind = src(noiseBuf);
    const wl = ctx.createBiquadFilter(); wl.type = 'lowpass'; wl.frequency.value = 700;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    wind.connect(wl).connect(windGain).connect(master);
    wind.start();
    ready = true;
  }

  function set(param, v, tc = 0.06){
    if (!param) return;
    param.setTargetAtTime(v, ctx.currentTime, tc);
  }

  /* rpm, throttle 0..1, speed m/s, slip m/s */
  function update(rpm, throttle, speed, slip){
    if (!ready || muted) return;
    const firing = Math.max(300, rpm) / 30;
    const rate = Math.max(0.8, Math.min(3.2, firing / LOOP_FIRING));
    for (const s of srcs) set(s.node.playbackRate, rate * (1 + s.det), 0.05);
    for (const o of oscs) set(o.node.frequency, Math.min(9000, firing * o.mult), 0.05);
    set(lowpass.frequency, 400 + 4600 * throttle, 0.08);
    set(engineGain.gain, 0.10 + 0.26 * throttle, 0.08);
    set(exhaustGain.gain, 0.03 + 0.10 * throttle, 0.1);
    set(intakeGain.gain, 0.015 + 0.05 * throttle, 0.1);
    set(tyreGain.gain, Math.min(0.16, Math.max(0, slip - 1.2) * 0.035), 0.1);
    set(tyreBand.frequency, 900 + Math.min(1600, slip * 140), 0.1);
    set(windGain.gain, Math.min(0.11, Math.pow(Math.min(1, speed / 50), 2) * 0.11), 0.2);
  }

  /* a gear change: 60 ms of silence, then a 25 ms attack and a thud */
  function shift(){
    if (!ready || muted) return;
    const t = ctx.currentTime;
    engineGain.gain.cancelScheduledValues(t);
    engineGain.gain.setValueAtTime(engineGain.gain.value, t);
    engineGain.gain.linearRampToValueAtTime(0.02, t + 0.06);
    engineGain.gain.linearRampToValueAtTime(engineGain.gain.value, t + 0.085);
    thud(0.5);
  }
  function thud(k = 1){
    if (!ready || muted) return;
    const t = ctx.currentTime;
    const s = src(noiseBuf, false);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22 * k, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    s.connect(f).connect(g).connect(master);
    s.start(t); s.stop(t + 0.2);
  }
  function backfire(){
    if (!ready || muted) return;
    const t = ctx.currentTime;
    const s = src(noiseBuf, false);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 320; f.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.30, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    s.connect(f).connect(g).connect(master);
    s.start(t); s.stop(t + 0.18);
    thud(0.6);
  }
  function impact(){
    if (!ready || muted) return;
    if (impactBuf){
      const s = src(impactBuf, false);
      const g = ctx.createGain(); g.gain.value = 0.5;
      s.connect(g).connect(master); s.start();
    } else thud(1.2);
  }
  function horn(){
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    for (const f of [392, 494]){
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'square'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + 0.55);
    }
  }
  function toggleMute(){
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.9;
    return muted;
  }
  return { init, update, shift, backfire, impact, horn, toggleMute, get ready(){ return ready; }, get failed(){ return failed; } };
}
