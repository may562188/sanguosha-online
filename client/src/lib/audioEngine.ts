/**
 * Commercial-Grade Audio Engine for 三国杀 Online.
 *
 * - Real acoustic orchestral Three Kingdoms Guofeng BGM (/assets/audio/bgm_battle.mp3)
 *   with automatic voice ducking (lowers BGM softly while voices speak!)
 * - 54 studio-mastered Neural Chinese MP3 voice lines (/assets/audio/voice/*.mp3):
 *   - All 14 basic & trick cards in BOTH male & female voices (matched to general gender!)
 *   - All 25 skills across all 16 generals with character-matched voices
 *   - Opening "开战！" callout
 * - 14 crisp procedural Web Audio combat & UI SFX
 * - Full iOS Safari / WeChat / Android Chrome / Huawei HarmonyOS unlock & lifecycle handling
 */

export interface AudioSettings {
  bgmEnabled: boolean;
  sfxEnabled: boolean;
  voiceEnabled: boolean;
}

const STORAGE_KEY = 'sgs_audio_settings_v1';
const BGM_URL = '/assets/audio/bgm_battle.mp3';
const BGM_NORMAL_VOL = 0.36;
const BGM_DUCKED_VOL = 0.16;

const SUPPORTED_CARD_VOICES = new Set([
  'slash',
  'dodge',
  'peach',
  'wuzhong',
  'guohe',
  'shunshou',
  'juedou',
  'nanman',
  'wanjian',
  'taoyuan',
  'wugu',
  'wuxie',
  'lebusishu',
  'shandian',
]);

const SUPPORTED_SKILL_VOICES = new Set([
  'jianxiong',
  'hujia',
  'fankui',
  'guicai',
  'ganglie',
  'tiandu',
  'yiji',
  'qingguo',
  'luoshen',
  'rende',
  'jijiang',
  'wusheng',
  'paoxiao',
  'guanxing',
  'kongcheng',
  'longdan',
  'zhiheng',
  'yingzi',
  'fanjian',
  'qixi',
  'wushuang',
  'jijiu',
  'qingnang',
  'lijian',
  'biyue',
]);

const PENTA = {
  D4: 293.66,
  E4: 329.63,
  Fs4: 369.99,
  A4: 440.0,
  B4: 493.88,
  D5: 587.33,
  E5: 659.25,
  Fs5: 739.99,
  A5: 880.0,
  B5: 987.77,
  D6: 1174.66,
};

function loadSettings(): AudioSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AudioSettings>;
      return {
        bgmEnabled: parsed.bgmEnabled ?? true,
        sfxEnabled: parsed.sfxEnabled ?? true,
        voiceEnabled: parsed.voiceEnabled ?? true,
      };
    }
  } catch {
    // ignore private browsing storage errors
  }
  return { bgmEnabled: true, sfxEnabled: true, voiceEnabled: true };
}

class SanguoshaAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Real orchestral BGM track via HTMLAudioElement (streamed cleanly on mobile!)
  private bgmAudio: HTMLAudioElement | null = null;
  private bgmActive = false;

  // Decoded voice AudioBuffer cache + sequential voice queue (max 2 queued)
  private voiceBufferCache = new Map<string, AudioBuffer>();
  private voicePendingFetch = new Map<string, Promise<AudioBuffer | null>>();
  private voiceQueue: string[] = [];
  private isPlayingVoice = false;
  private currentVoiceSource: AudioBufferSourceNode | null = null;
  private currentHtmlVoice: HTMLAudioElement | null = null;
  private duckRestoreTimer: number | null = null;

  private settings: AudioSettings = loadSettings();
  private listeners = new Set<(s: AudioSettings) => void>();
  private unlocked = false;

  constructor() {
    if (typeof window !== 'undefined') {
      const unlockHandler = () => {
        this.unlock();
      };
      window.addEventListener('pointerdown', unlockHandler, { passive: true });
      window.addEventListener('touchstart', unlockHandler, { passive: true });
      window.addEventListener('click', unlockHandler, { passive: true });
      window.addEventListener('keydown', unlockHandler, { passive: true });

      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          if (this.bgmAudio && !this.bgmAudio.paused) {
            this.bgmAudio.pause();
          }
          if (this.ctx) {
            void this.ctx.suspend().catch(() => {});
          }
        } else if (this.unlocked) {
          if (this.ctx) {
            void this.ctx.resume().catch(() => {});
          }
          if (this.bgmActive && this.settings.bgmEnabled) {
            this.startBgm();
          }
        }
      });
    }
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public subscribe(listener: (s: AudioSettings) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSettings());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitSettings() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // ignore
    }
    const snap = this.getSettings();
    for (const l of this.listeners) l(snap);
  }

  public setBgmEnabled(enabled: boolean) {
    this.settings.bgmEnabled = enabled;
    this.emitSettings();
    this.unlock();
    if (enabled && this.bgmActive) {
      this.startBgm();
    } else {
      this.stopBgm();
    }
  }

  public setSfxEnabled(enabled: boolean) {
    this.settings.sfxEnabled = enabled;
    this.emitSettings();
    if (enabled) {
      this.unlock();
      this.playClick();
    }
  }

  public setVoiceEnabled(enabled: boolean) {
    this.settings.voiceEnabled = enabled;
    this.emitSettings();
    if (!enabled) {
      this.voiceQueue = [];
      this.stopCurrentVoice();
    } else {
      this.unlock();
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.92;
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.65;
      this.sfxGain.connect(this.masterGain);

      this.voiceGain = this.ctx.createGain();
      this.voiceGain.gain.value = 1.05;
      this.voiceGain.connect(this.masterGain);

      const sampleRate = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sampleRate, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < sampleRate; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  private ensureBgmAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.bgmAudio) {
      const el = new Audio(BGM_URL);
      el.loop = true;
      el.preload = 'auto';
      el.volume = BGM_NORMAL_VOL;
      this.bgmAudio = el;
    }
    return this.bgmAudio;
  }

  public unlock() {
    const ctx = this.ensureContext();
    this.unlocked = true;
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    if (this.bgmActive && this.settings.bgmEnabled) {
      this.startBgm();
    }
  }

  public enterBattleMusic() {
    this.bgmActive = true;
    // Preload common card voices so first play is instant
    this.preloadCommonVoices();
    if (this.settings.bgmEnabled && this.unlocked) {
      this.startBgm();
    }
  }

  public leaveBattleMusic() {
    this.bgmActive = false;
    this.stopBgm();
    this.voiceQueue = [];
    this.stopCurrentVoice();
  }

  private startBgm() {
    if (!this.settings.bgmEnabled || document.hidden) return;
    const el = this.ensureBgmAudio();
    if (!el) return;
    el.volume = this.isPlayingVoice ? BGM_DUCKED_VOL : BGM_NORMAL_VOL;
    if (el.paused) {
      void el.play().catch(() => {
        // Will auto-retry on next user gesture via unlock()
      });
    }
  }

  private stopBgm() {
    if (this.bgmAudio && !this.bgmAudio.paused) {
      this.bgmAudio.pause();
    }
  }

  private duckBgm(duck: boolean) {
    if (!this.bgmAudio) return;
    if (this.duckRestoreTimer !== null) {
      window.clearTimeout(this.duckRestoreTimer);
      this.duckRestoreTimer = null;
    }
    if (duck) {
      this.bgmAudio.volume = BGM_DUCKED_VOL;
    } else {
      this.duckRestoreTimer = window.setTimeout(() => {
        if (this.bgmAudio && !this.isPlayingVoice) {
          this.bgmAudio.volume = BGM_NORMAL_VOL;
        }
      }, 220);
    }
  }

  // ==================== Studio Neural Voice Playback ====================

  private preloadCommonVoices() {
    const urls = [
      '/assets/audio/voice/battle_start.mp3',
      '/assets/audio/voice/card_slash_m.mp3',
      '/assets/audio/voice/card_dodge_m.mp3',
      '/assets/audio/voice/card_peach_m.mp3',
      '/assets/audio/voice/card_wuzhong_m.mp3',
      '/assets/audio/voice/card_guohe_m.mp3',
      '/assets/audio/voice/card_shunshou_m.mp3',
      '/assets/audio/voice/card_juedou_m.mp3',
    ];
    for (const u of urls) {
      void this.loadVoiceBuffer(u);
    }
  }

  private async loadVoiceBuffer(url: string): Promise<AudioBuffer | null> {
    const cached = this.voiceBufferCache.get(url);
    if (cached) return cached;
    const inflight = this.voicePendingFetch.get(url);
    if (inflight) return inflight;

    const ctx = this.ensureContext();
    if (!ctx) return null;

    const task = fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((ab) => (ab ? ctx.decodeAudioData(ab.slice(0)) : null))
      .then((buf) => {
        if (buf) this.voiceBufferCache.set(url, buf);
        this.voicePendingFetch.delete(url);
        return buf;
      })
      .catch(() => {
        this.voicePendingFetch.delete(url);
        return null;
      });

    this.voicePendingFetch.set(url, task);
    return task;
  }

  private stopCurrentVoice() {
    if (this.currentVoiceSource) {
      try {
        this.currentVoiceSource.onended = null;
        this.currentVoiceSource.stop();
      } catch {
        // ignore
      }
      this.currentVoiceSource = null;
    }
    if (this.currentHtmlVoice) {
      try {
        this.currentHtmlVoice.onended = null;
        this.currentHtmlVoice.pause();
      } catch {
        // ignore
      }
      this.currentHtmlVoice = null;
    }
    this.isPlayingVoice = false;
    this.duckBgm(false);
  }

  private enqueueVoice(url: string, priority: 'normal' | 'high' = 'normal') {
    if (!this.settings.voiceEnabled || document.hidden) return;
    // Deduplicate identical consecutive clip
    if (this.voiceQueue[this.voiceQueue.length - 1] === url) return;

    if (priority === 'high') {
      // High-priority clips (e.g. "开战！" or immediate player card play) replace stale queue
      this.voiceQueue = [url];
    } else {
      // Keep queue super snappy (at most 2 pending clips so rapid AI turns stay synced)
      if (this.voiceQueue.length >= 2) {
        this.voiceQueue.shift();
      }
      this.voiceQueue.push(url);
    }

    if (!this.isPlayingVoice) {
      void this.drainVoiceQueue();
    }
  }

  private async drainVoiceQueue() {
    if (this.isPlayingVoice) return;
    const nextUrl = this.voiceQueue.shift();
    if (!nextUrl || !this.settings.voiceEnabled) {
      this.duckBgm(false);
      return;
    }

    this.isPlayingVoice = true;
    this.duckBgm(true);

    const finish = () => {
      this.currentVoiceSource = null;
      this.currentHtmlVoice = null;
      this.isPlayingVoice = false;
      if (this.voiceQueue.length > 0 && this.settings.voiceEnabled) {
        void this.drainVoiceQueue();
      } else {
        this.duckBgm(false);
      }
    };

    try {
      const ctx = this.ensureContext();
      if (ctx && this.voiceGain) {
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {});
        }
        const buf = await this.loadVoiceBuffer(nextUrl);
        if (buf && ctx.state === 'running') {
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.connect(this.voiceGain);
          this.currentVoiceSource = src;
          src.onended = finish;
          src.start();
          return;
        }
      }

      // Fallback to HTMLAudioElement if AudioContext decode unavailable
      const el = new Audio(nextUrl);
      el.volume = 0.95;
      this.currentHtmlVoice = el;
      el.onended = finish;
      el.onerror = finish;
      await el.play();
    } catch {
      finish();
    }
  }

  /** Play card announcement voice ("杀！", "无中生有！", "顺手牵羊！", "过河拆桥！", "决斗！", "闪电！", etc.) */
  public speakCard(cardKey: string, gender: 'male' | 'female' = 'male') {
    if (!SUPPORTED_CARD_VOICES.has(cardKey)) return;
    const suffix = gender === 'female' ? 'f' : 'm';
    this.enqueueVoice(`/assets/audio/voice/card_${cardKey}_${suffix}.mp3`);
  }

  /** Play general's iconic skill voice line */
  public speakSkill(skillId: string) {
    if (!SUPPORTED_SKILL_VOICES.has(skillId)) return;
    this.enqueueVoice(`/assets/audio/voice/skill_${skillId}.mp3`);
  }

  /** Play dramatic opening "开战！" voice */
  public speakBattleStart() {
    this.enqueueVoice('/assets/audio/voice/battle_start.mp3', 'high');
  }

  // ==================== Crisp Procedural Combat & UI SFX ====================

  private pluckString(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    startTime: number,
    volume: number,
    duration: number,
  ) {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const osc2Gain = ctx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, startTime);
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, startTime);
    osc2Gain.gain.value = 0.25;

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(3400, freq * 5), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.4), startTime + duration);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + duration + 0.04);
    osc2.stop(startTime + duration + 0.04);
  }

  private hitDrum(ctx: AudioContext, dest: AudioNode, startTime: number, volume: number) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(112, startTime);
    osc.frequency.exponentialRampToValueAtTime(45, startTime + 0.28);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.34);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + 0.36);
  }

  private playFilteredNoise(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    duration: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    volume: number,
    q = 1.2,
  ) {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freqStart, startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, freqEnd), startTime + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(startTime);
    src.stop(startTime + duration + 0.03);
  }

  private canPlaySfx(): { ctx: AudioContext; dest: GainNode } | null {
    if (!this.settings.sfxEnabled) return null;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return null;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    return { ctx, dest: this.sfxGain };
  }

  public playClick() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(780, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.055);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playCardSelect() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    this.playFilteredNoise(ctx, dest, now, 0.065, 'bandpass', 2200, 3400, 0.22, 1.8);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.045);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playCardPlay() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    this.playFilteredNoise(ctx, dest, now, 0.14, 'bandpass', 1800, 680, 0.34, 1.1);
  }

  public playDeal() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      this.playFilteredNoise(
        ctx,
        dest,
        now + i * 0.075,
        0.07,
        'bandpass',
        2600 - i * 180,
        1100,
        0.24,
        1.5,
      );
    }
  }

  public playBattleStart() {
    const r = this.canPlaySfx();
    if (r) {
      const { ctx, dest } = r;
      const now = ctx.currentTime;
      this.hitDrum(ctx, dest, now, 0.72);
      this.hitDrum(ctx, dest, now + 0.22, 0.88);
      this.playFilteredNoise(ctx, dest, now + 0.18, 0.42, 'highpass', 3800, 1800, 0.24, 2.2);
      this.pluckString(ctx, dest, PENTA.D5, now + 0.22, 0.3, 0.9);
      this.pluckString(ctx, dest, PENTA.A5, now + 0.3, 0.26, 1.0);
    }
    this.speakBattleStart();
  }

  public playSlash() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    this.playFilteredNoise(ctx, dest, now, 0.22, 'bandpass', 3600, 420, 0.52, 1.4);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.18);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playDodge() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    this.playFilteredNoise(ctx, dest, now, 0.18, 'bandpass', 900, 3200, 0.34, 2.0);
  }

  public playHeal() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    [PENTA.D5, PENTA.Fs5, PENTA.A5, PENTA.D6].forEach((f, idx) => {
      this.pluckString(ctx, dest, f, now + idx * 0.065, 0.26, 0.85);
    });
  }

  public playTrick() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    this.pluckString(ctx, dest, PENTA.E5, now, 0.3, 1.0);
    this.pluckString(ctx, dest, PENTA.B5, now + 0.05, 0.26, 1.1);
    this.playFilteredNoise(ctx, dest, now, 0.24, 'bandpass', 2400, 1200, 0.16, 2.4);
  }

  public playEquip() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    [1320, 2640, 3960].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.02);
      gain.gain.setValueAtTime(0.18 / (i + 1), now + i * 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now + i * 0.02);
      osc.stop(now + 0.35);
    });
  }

  public playDamage() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    this.hitDrum(ctx, dest, now, 0.82);
    this.playFilteredNoise(ctx, dest, now, 0.16, 'lowpass', 900, 180, 0.42, 0.9);
  }

  public playSkill() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    this.pluckString(ctx, dest, PENTA.A4, now, 0.3, 0.85);
    this.pluckString(ctx, dest, PENTA.D5, now + 0.055, 0.3, 0.95);
    this.pluckString(ctx, dest, PENTA.A5, now + 0.11, 0.28, 1.1);
  }

  public playTurnStart() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    this.pluckString(ctx, dest, PENTA.Fs5, now, 0.2, 0.55);
    this.pluckString(ctx, dest, PENTA.A5, now + 0.08, 0.22, 0.65);
  }

  public playDeath() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    this.hitDrum(ctx, dest, now, 0.78);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(82, now + 0.95);
    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 1.05);
  }

  public playMatchEnd(won: boolean) {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    const seq = won
      ? [PENTA.D4, PENTA.Fs4, PENTA.A4, PENTA.D5, PENTA.Fs5, PENTA.A5]
      : [PENTA.A4, PENTA.Fs4, PENTA.E4, PENTA.D4];
    seq.forEach((f, i) => {
      this.pluckString(ctx, dest, f, now + i * (won ? 0.09 : 0.18), 0.32, 1.25);
    });
    if (won) this.hitDrum(ctx, dest, now, 0.65);
  }
}

export const audioEngine = new SanguoshaAudioEngine();
