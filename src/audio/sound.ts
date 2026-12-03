/**
 * Effects are synthesized with WebAudio (no audio files). The background music is a looped track
 * ("Shakkar" by Chris Murphy, CC0, see docs/SOURCES.md), loaded only once music first plays
 * and looped gaplessly as an AudioBuffer.
 * The AudioContext only starts after the first user input (browser requirement).
 */
export type Sfx = 'click' | 'move' | 'hit' | 'found' | 'turn' | 'tech' | 'victory' | 'error';

export interface SoundSettings {
  master: number;
  sfx: number;
  music: number;
  musicOn: boolean;
}

const MUSIC_URL = `${import.meta.env.BASE_URL}music/shakkar.ogg`;
/** Fade in of the music in seconds (fade out takes a third of it). */
const MUSIC_FADE = 1.5;

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain!: GainNode;
  private sfxGain!: GainNode;
  private musicGain!: GainNode;
  /** Decoded track (resolves to null when loading failed). */
  private musicBuffer: Promise<AudioBuffer | null> | null = null;
  private musicSource: AudioBufferSourceNode | null = null;
  private musicFade!: GainNode;
  /** Wanted state – loading is asynchronous, so a later stop must win over an earlier start. */
  private musicWanted = false;
  private settings: SoundSettings = { master: 0.7, sfx: 0.8, music: 0.35, musicOn: true };

  /** Call on the first click/key press. */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.masterGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.musicGain = this.ctx.createGain();
    this.musicFade = this.ctx.createGain();
    this.sfxGain.connect(this.masterGain);
    this.musicFade.connect(this.musicGain).connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);
    this.apply(this.settings);
  }

  apply(s: SoundSettings): void {
    this.settings = { ...s };
    if (!this.ctx) return;
    this.masterGain.gain.value = s.master;
    this.sfxGain.gain.value = s.sfx;
    this.musicGain.gain.value = s.music;
    if (s.musicOn && s.music > 0) this.startMusic();
    else this.stopMusic();
  }

  private tone(freq: number, start: number, dur: number, type: OscillatorType, vol: number, out: AudioNode, glide?: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    if (glide) o.frequency.exponentialRampToValueAtTime(glide, start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + Math.min(0.02, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(out);
    o.start(start);
    o.stop(start + dur + 0.05);
  }

  private noise(start: number, dur: number, vol: number): void {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(filter).connect(g).connect(this.sfxGain);
    src.start(start);
  }

  play(name: Sfx): void {
    if (!this.ctx || this.settings.sfx <= 0 || this.settings.master <= 0) return;
    const t = this.ctx.currentTime + 0.01;
    const out = this.sfxGain;
    switch (name) {
      case 'click':
        this.tone(880, t, 0.05, 'triangle', 0.08, out);
        break;
      case 'move':
        this.tone(330, t, 0.12, 'sine', 0.1, out, 392);
        break;
      case 'hit':
        this.noise(t, 0.25, 0.35);
        this.tone(140, t, 0.25, 'square', 0.12, out, 70);
        break;
      case 'found':
        [0, 4, 7, 12].forEach((s, k) => this.tone(midi(60 + s), t + k * 0.09, 0.5, 'triangle', 0.12, out));
        break;
      case 'turn':
        this.tone(midi(67), t, 0.25, 'sine', 0.1, out);
        this.tone(midi(72), t + 0.12, 0.35, 'sine', 0.1, out);
        break;
      case 'tech':
        [0, 7, 12, 16].forEach((s, k) => this.tone(midi(64 + s), t + k * 0.07, 0.4, 'sine', 0.1, out));
        break;
      case 'victory':
        [0, 4, 7, 12, 16, 19, 24].forEach((s, k) => this.tone(midi(60 + s), t + k * 0.12, 0.9, 'triangle', 0.12, out));
        break;
      case 'error':
        this.tone(220, t, 0.18, 'square', 0.06, out, 180);
        break;
    }
  }

  private loadMusic(): Promise<AudioBuffer | null> {
    this.musicBuffer ??= fetch(MUSIC_URL)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status} ${MUSIC_URL}`))))
      .then((data) => this.ctx!.decodeAudioData(data))
      .catch((err: unknown) => {
        // Without music (offline, format not supported) the game simply plays on silently.
        console.warn('Music could not be loaded:', err);
        return null;
      });
    return this.musicBuffer;
  }

  private startMusic(): void {
    if (!this.ctx || this.musicWanted) return;
    this.musicWanted = true;
    void this.loadMusic().then((buffer) => {
      const ctx = this.ctx;
      if (!ctx || !buffer || !this.musicWanted || this.musicSource) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(this.musicFade);
      const t = ctx.currentTime;
      this.musicFade.gain.cancelScheduledValues(t);
      this.musicFade.gain.setValueAtTime(0, t);
      this.musicFade.gain.linearRampToValueAtTime(1, t + MUSIC_FADE);
      src.start(t);
      this.musicSource = src;
    });
  }

  private stopMusic(): void {
    this.musicWanted = false;
    const src = this.musicSource;
    if (!src || !this.ctx) return;
    this.musicSource = null;
    const t = this.ctx.currentTime;
    const end = t + MUSIC_FADE / 3;
    this.musicFade.gain.cancelScheduledValues(t);
    this.musicFade.gain.setValueAtTime(this.musicFade.gain.value, t);
    this.musicFade.gain.linearRampToValueAtTime(0, end);
    src.stop(end);
  }
}
