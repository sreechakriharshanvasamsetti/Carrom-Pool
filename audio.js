// All sound is synthesised with the Web Audio API.
export class Sound {
  constructor(vol) { this.vol = vol; this.ctx = null; this.pack = 'wood'; this.recent = []; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = this.ctx = new C();
    this.master = c.createGain();
    const comp = c.createDynamicsCompressor(); this.master.connect(comp); comp.connect(c.destination);
    this.bus = {};
    for (const k of ['music','sfx','ambient']) { this.bus[k] = c.createGain(); this.bus[k].connect(this.master); }
    this.noise = c.createBuffer(1, c.sampleRate*2, c.sampleRate);
    const d = this.noise.getChannelData(0); for (let i=0;i<d.length;i++) d[i] = Math.random()*2-1;
    // sliding sound: looped noise whose level follows striker speed
    this.slideGain = c.createGain(); this.slideGain.gain.value = 0;
    this.slideFilter = c.createBiquadFilter(); this.slideFilter.type = 'bandpass'; this.slideFilter.frequency.value = 1400; this.slideFilter.Q.value = 0.7;
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; s.connect(this.slideFilter); this.slideFilter.connect(this.slideGain); this.slideGain.connect(this.bus.sfx); s.start();
    // room ambience: very low filtered noise with a slow swell
    const a = c.createBufferSource(); a.buffer = this.noise; a.loop = true;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320;
    const ag = c.createGain(); ag.gain.value = 0.09;
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 0.035; lfo.connect(lg); lg.connect(ag.gain); lfo.start();
    a.connect(lp); lp.connect(ag); ag.connect(this.bus.ambient); a.start();
    this.apply();
    this.nextNote = c.currentTime + 0.5; this.beat = 0;
    setInterval(() => this.music(), 250);
  }
  apply() {
    if (!this.ctx) return;
    const v = this.vol, t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(v.mute ? 0 : 1, t, 0.02);
    for (const k of ['music','sfx','ambient']) this.bus[k].gain.setTargetAtTime(v[k], t, 0.05);
  }
  tone(freq, dur, gain, { type='sine', bus='sfx', at=0, attack=0.002, slide=1 } = {}) {
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slide !== 1) o.frequency.exponentialRampToValueAtTime(freq*slide, t+dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t+attack); g.gain.exponentialRampToValueAtTime(0.0001, t+dur);
    o.connect(g); g.connect(this.bus[bus]); o.start(t); o.stop(t+dur+0.02);
  }
  burst(freq, q, dur, gain, at=0, type='bandpass') {
    const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t+dur);
    s.connect(f); f.connect(g); g.connect(this.bus.sfx); s.start(t, Math.random()*1.5); s.stop(t+dur+0.02);
  }
  // limit how many collision voices can start in a short window
  allow() {
    const t = this.ctx.currentTime; this.recent = this.recent.filter(x => t - x < 0.09);
    if (this.recent.length >= 6) return false; this.recent.push(t); return true;
  }
  voice(f) { return this.pack === 'marble' ? f*1.55 : this.pack === 'soft' ? f*0.7 : f; }
  hit(types, speed, chain=0) {
    if (!this.ctx || !this.allow()) return;
    const v = Math.min(1, speed/260), g = 0.05 + 0.5*v*v + 0.08*v;
    let base = types.includes('queen') ? 1320 : types.includes('black') && !types.includes('white') ? 860 : 1080;
    if (types.includes('striker')) base *= 0.82;
    base = this.voice(base) * (1 + (Math.random()-.5)*0.07) * (1 + Math.min(chain,8)*0.025);
    this.tone(base, 0.07, g*0.55); this.tone(base*2.31, 0.035, g*0.25); this.tone(base*0.47, 0.05, g*0.3);
    this.burst(base*2.6, 1.2, 0.018, g*0.9);
    if (types.includes('queen')) this.tone(base*1.5, 0.22, g*0.12);
  }
  wall(speed) {
    if (!this.ctx || !this.allow()) return;
    const v = Math.min(1, speed/260), g = 0.04 + 0.4*v;
    this.tone(this.voice(210), 0.11, g*0.8, { slide:0.6 }); this.burst(this.voice(700), 0.8, 0.045, g*0.7);
  }
  release(power) { if (!this.ctx) return; this.burst(3200, 0.9, 0.03, 0.35+0.4*power); this.tone(this.voice(520), 0.06, 0.2+0.25*power, { slide:0.5 }); }
  tick() { if (this.ctx) this.burst(2400, 3, 0.012, 0.12); }
  slide(speed) {
    if (!this.ctx) return;
    this.slideGain.gain.setTargetAtTime(Math.min(0.16, speed/1700), this.ctx.currentTime, 0.04);
    this.slideFilter.frequency.setTargetAtTime(700 + speed*4, this.ctx.currentTime, 0.04);
  }
  pocket() {
    if (!this.ctx) return;
    this.tone(this.voice(190), 0.22, 0.6, { slide:0.45 }); this.burst(420, 1, 0.12, 0.5);
    [0.09, 0.16, 0.21].forEach((at,i) => { this.burst(this.voice(1500)-i*250, 4, 0.035, 0.28/(i+1), at); this.tone(this.voice(300)-i*30, 0.07, 0.2/(i+1), { at }); });
  }
  chime(notes, gap=0.11) { if (this.ctx) notes.forEach((n,i) => this.tone(n, 0.7, 0.14, { at:i*gap, attack:0.015 })); }
  victory() { this.chime([523.25, 659.25, 783.99, 1046.5, 1318.5], 0.14); }
  foul() { this.chime([311, 233], 0.16); }
  // slow pentatonic plucks, scheduled a little ahead
  music() {
    const c = this.ctx; if (!c || c.state !== 'running' || this.vol.mute || this.vol.music <= 0) { if (c) this.nextNote = c.currentTime + 0.2; return; }
    const scale = [196, 220, 261.63, 293.66, 329.63, 392, 440, 523.25];
    while (this.nextNote < c.currentTime + 0.6) {
      const at = Math.max(0, this.nextNote - c.currentTime), b = this.beat++;
      if (b % 8 === 0) for (const f of [[130.8,196],[110,164.8],[87.3,130.8],[98,146.8]][(b/8)%4]) this.tone(f, 5.2, 0.09, { bus:'music', at, attack:1.4, type:'triangle' });
      if (Math.random() < 0.45) this.tone(scale[(Math.random()*scale.length)|0], 1.6, 0.11, { bus:'music', at, attack:0.008 });
      this.nextNote += 0.62;
    }
  }
}
