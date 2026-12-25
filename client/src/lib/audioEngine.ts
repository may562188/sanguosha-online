/**
 * Commercial-grade Zero-Dependency Guofeng Audio Engine for 三国杀 Online.
 *
 * - Pentatonic Chinese Guzheng + War Drum looping BGM (Web Audio API)
 * - 14 crisp procedural UI & combat SFX (zero network latency, no external files)
 * - Optional Mandarin Chinese general skill & card voice lines (SpeechSynthesis)
 * - Full iOS Safari / WeChat / Android / Huawei HarmonyOS auto-unlock & lifecycle handling
 */

export interface AudioSettings {
  bgmEnabled: boolean;
  sfxEnabled: boolean;
  voiceEnabled: boolean;
}

const STORAGE_KEY = 'sgs_audio_settings_v1';

// D Major Pentatonic scale frequencies (Hz): D, E, F#, A, B
const PENTA: Record<string, number> = {
  D3: 146.83,
  E3: 164.81,
  Fs3: 185.0,
  A3: 220.0,
  B3: 246.94,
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

// Atmospheric 32-step (eighth-note) Three Kingdoms guzheng melody motif
const MELODY_STEPS: (string | null)[] = [
  'A4', null, 'B4', 'A4', 'Fs4', null, 'E4', 'D4',
  'E4', null, 'Fs4', 'A4', 'B4', null, 'A4', null,
  'D5', null, 'B4', 'A4', 'Fs4', 'A4', 'E4', null,
  'Fs4', 'E4', 'D4', null, 'A3', null, 'D4', null,
];

const BASS_STEPS: (string | null)[] = [
  'D3', null, null, null, 'A3', null, null, null,
  'E3', null, null, null, 'B3', null, null, null,
  'Fs3', null, null, null, 'D3', null, null, null,
  'A3', null, null, null, 'D3', null, 'A3', null,
];

const DRUM_STEPS: ('heavy' | 'light' | null)[] = [
  'heavy', null, null, 'light', null, null, 'light', null,
  'heavy', null, null, null, 'light', null, 'light', null,
  'heavy', null, null, 'light', null, null, 'light', null,
  'heavy', null, 'light', null, 'heavy', null, null, null,
];

// Authentic Chinese voice lines for all 16 generals & skills
const GENERAL_VOICE_LINES: Record<string, string> = {
  jianxiong: '宁教我负天下人，休教天下人负我！',
  hujia: '魏将何在，速来护驾！',
  fankui: '下次注意点！',
  guicai: '天命？哈哈哈哈！',
  ganglie: '鼠辈，竟敢伤我！',
  tiandu: '就这样吧。',
  yiji: '锦囊妙计，可安天下。',
  qingguo: '凌波微步，罗袜生尘。',
  luoshen: '仿佛兮若轻云之蔽月。',
  rende: '以德服人，天下归心！',
  jijiang: '蜀将何在！',
  wusheng: '观尔乃插标卖首！',
  paoxiao: '燕人张翼德在此！',
  guanxing: '观今夜天象，知天下大事。',
  kongcheng: '琴音已起，请君退兵。',
  longdan: '常山赵子龙，进退自如！',
  zhiheng: '容我三思！',
  yingzi: '哈哈哈哈！',
  fanjian: '挣扎吧，在血和暗的深渊里！',
  qixi: '你的牌太多了！',
  wushuang: '谁能挡我！',
  jijiu: '别紧张，有老夫呢。',
  qingnang: '早睡早起，方能养生。',
  lijian: '夫君，你要替妾身做主啊！',
  biyue: '失礼了。',
};

const CARD_VOICE_LINES: Record<string, string> = {
  slash: '杀！',
  dodge: '闪！',
  peach: '桃！',
  wuzhong: '无中生有',
  guohe: '过河拆桥',
  shunshou: '顺手牵羊',
  juedou: '决斗！',
  nanman: '南蛮入侵！',
  wanjian: '万箭齐发！',
  taoyuan: '桃园结义',
  wugu: '五谷丰登',
  wuxie: '无懈可击！',
  lebusishu: '乐不思蜀',
  shandian: '闪电！',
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
    // ignore storage errors in private browsing
  }
  return { bgmEnabled: true, sfxEnabled: true, voiceEnabled: true };
}

class SanguoshaAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private settings: AudioSettings = loadSettings();
  private listeners = new Set<(s: AudioSettings) => void>();

  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmActive = false;
  private unlocked = false;
  private lastVoiceAt = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      const unlockHandler = () => {
        this.unlock();
      };
      window.addEventListener('pointerdown', unlockHandler, { passive: true });
      window.addEventListener('touchstart', unlockHandler, { passive: true });
      window.addEventListener('keydown', unlockHandler, { passive: true });

      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) {
          void this.ctx.suspend().catch(() => {});
        } else if (this.unlocked) {
          void this.ctx.resume().catch(() => {});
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
      this.startBgmLoop();
    } else {
      this.stopBgmLoop();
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
    if (!enabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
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
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(this.ctx.destination);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.24;
      this.bgmGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.72;
      this.sfxGain.connect(this.masterGain);

      // Pre-generate 1s white noise buffer for card flutter / wind / slash / drum textures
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

  public unlock() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.unlocked = true;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    if (this.bgmActive && this.settings.bgmEnabled && this.bgmTimer === null) {
      this.startBgmLoop();
    }
  }

  /** Activate battle BGM (starts playing as soon as user interacts or immediately if unlocked) */
  public enterBattleMusic() {
    this.bgmActive = true;
    if (this.settings.bgmEnabled && this.unlocked) {
      this.startBgmLoop();
    }
  }

  public leaveBattleMusic() {
    this.bgmActive = false;
    this.stopBgmLoop();
  }

  private startBgmLoop() {
    if (this.bgmTimer !== null || !this.settings.bgmEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    if (this.bgmGain) {
      this.bgmGain.gain.setTargetAtTime(0.24, ctx.currentTime, 0.25);
    }

    // 96 BPM eighth-note step (~312ms per step)
    const STEP_MS = 315;
    const tick = () => {
      if (!this.bgmActive || !this.settings.bgmEnabled || document.hidden) return;
      const c = this.ctx;
      if (!c || c.state !== 'running' || !this.bgmGain) return;

      const idx = this.bgmStep % MELODY_STEPS.length;
      const now = c.currentTime + 0.02;

      const mel = MELODY_STEPS[idx];
      if (mel && PENTA[mel]) {
        this.pluckGuzheng(c, this.bgmGain, PENTA[mel], now, 0.34, 1.35);
      }

      const bass = BASS_STEPS[idx];
      if (bass && PENTA[bass]) {
        this.pluckGuzheng(c, this.bgmGain, PENTA[bass], now, 0.26, 2.2);
      }

      const drum = DRUM_STEPS[idx];
      if (drum) {
        this.hitSoftDrum(c, this.bgmGain, now, drum === 'heavy' ? 0.32 : 0.14);
      }

      this.bgmStep = (this.bgmStep + 1) % MELODY_STEPS.length;
    };

    tick();
    this.bgmTimer = window.setInterval(tick, STEP_MS);
  }

  private stopBgmLoop() {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    if (this.ctx && this.bgmGain) {
      this.bgmGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.15);
    }
  }

  /** Warm plucked Chinese Guzheng string timbre */
  private pluckGuzheng(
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

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, startTime);
    // Subtle authentic string pitch bend on attack
    osc1.frequency.exponentialRampToValueAtTime(freq * 1.003, startTime + 0.03);
    osc1.frequency.exponentialRampToValueAtTime(freq, startTime + 0.14);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, startTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(3400, freq * 5.2), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.4), startTime + duration);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.25;

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + duration + 0.05);
    osc2.stop(startTime + duration + 0.05);
  }

  /** Deep subtle ancient Chinese war drum */
  private hitSoftDrum(ctx: AudioContext, dest: AudioNode, startTime: number, volume: number) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(112, startTime);
    osc.frequency.exponentialRampToValueAtTime(48, startTime + 0.26);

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

  // ==================== 14 Procedural UI & Combat SFX ====================

  /** Crisp wooden/jade button & general pick click */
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

  /** Snappy parchment lift sound when tapping a hand card */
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

  /** Card play / discard swoosh */
  public playCardPlay() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    this.playFilteredNoise(ctx, dest, now, 0.14, 'bandpass', 1800, 680, 0.34, 1.1);
  }

  /** Opening deal flutter (staggered card flip sounds) */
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

  /** Dramatic war drums + blade unsheathe on match start ("开战!") */
  public playBattleStart() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    // Double war drum hit
    this.hitSoftDrum(ctx, dest, now, 0.7);
    this.hitSoftDrum(ctx, dest, now + 0.22, 0.85);
    // Metallic sword shimmer
    this.playFilteredNoise(ctx, dest, now + 0.18, 0.42, 'highpass', 3800, 1800, 0.24, 2.2);
    this.pluckGuzheng(ctx, dest, PENTA.D5, now + 0.22, 0.32, 0.9);
    this.pluckGuzheng(ctx, dest, PENTA.A5, now + 0.3, 0.28, 1.0);
  }

  /** Fierce blade whoosh for 杀 */
  public playSlash() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    this.playFilteredNoise(ctx, dest, now, 0.22, 'bandpass', 3600, 420, 0.55, 1.4);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.18);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  /** Agile wind swoosh for 闪 */
  public playDodge() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    this.playFilteredNoise(ctx, dest, now, 0.18, 'bandpass', 900, 3200, 0.36, 2.0);
  }

  /** Warm ascending guzheng chime for 桃 / heal */
  public playHeal() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    const notes = [PENTA.D5, PENTA.Fs5, PENTA.A5, PENTA.D6];
    notes.forEach((f, idx) => {
      this.pluckGuzheng(ctx, dest, f, now + idx * 0.065, 0.28, 0.85);
    });
  }

  /** Mystical bronze bell / jade chime for trick cards */
  public playTrick() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    this.pluckGuzheng(ctx, dest, PENTA.E5, now, 0.34, 1.1);
    this.pluckGuzheng(ctx, dest, PENTA.B5, now + 0.05, 0.28, 1.2);
    this.playFilteredNoise(ctx, dest, now, 0.24, 'bandpass', 2400, 1200, 0.18, 2.4);
  }

  /** Metallic armor / weapon clink for equips */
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

  /** Visceral heavy hit thud when taking HP damage */
  public playDamage() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    this.hitSoftDrum(ctx, dest, now, 0.85);
    this.playFilteredNoise(ctx, dest, now, 0.16, 'lowpass', 900, 180, 0.45, 0.9);
  }

  /** Radiant golden skill activation burst */
  public playSkill() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    this.pluckGuzheng(ctx, dest, PENTA.A4, now, 0.34, 0.9);
    this.pluckGuzheng(ctx, dest, PENTA.D5, now + 0.055, 0.34, 1.0);
    this.pluckGuzheng(ctx, dest, PENTA.A5, now + 0.11, 0.3, 1.15);
    this.playFilteredNoise(ctx, dest, now, 0.25, 'highpass', 2800, 1200, 0.16, 1.5);
  }

  /** Crisp turn-start chime */
  public playTurnStart() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    this.pluckGuzheng(ctx, dest, PENTA.Fs5, now, 0.22, 0.55);
    this.pluckGuzheng(ctx, dest, PENTA.A5, now + 0.08, 0.24, 0.65);
  }

  /** Dramatic death gong */
  public playDeath() {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    this.hitSoftDrum(ctx, dest, now, 0.78);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(82, now + 0.95);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 1.05);
  }

  /** Triumphant victory or solemn defeat fanfare */
  public playMatchEnd(won: boolean) {
    const r = this.canPlaySfx();
    if (!r) return;
    const { ctx, dest } = r;
    const now = ctx.currentTime;
    const seq = won
      ? [PENTA.D4, PENTA.Fs4, PENTA.A4, PENTA.D5, PENTA.Fs5, PENTA.A5]
      : [PENTA.A4, PENTA.Fs4, PENTA.E4, PENTA.D4];
    seq.forEach((f, i) => {
      this.pluckGuzheng(ctx, dest, f, now + i * (won ? 0.09 : 0.18), 0.34, 1.3);
    });
    if (won) this.hitSoftDrum(ctx, dest, now, 0.65);
  }

  // ==================== Optional Chinese Voice Lines ====================

  public speakSkill(skillIdOrName: string, fallbackText?: string) {
    const line = GENERAL_VOICE_LINES[skillIdOrName] || fallbackText;
    if (line) this.speak(line, 1.05);
  }

  public speakCard(cardKey: string) {
    const line = CARD_VOICE_LINES[cardKey];
    if (line) this.speak(line, 1.15);
  }

  public speak(text: string, rate = 1.08) {
    if (!this.settings.voiceEnabled || !this.unlocked) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const now = Date.now();
    // Prevent overlapping voice spam during fast AI turns
    if (now - this.lastVoiceAt < 950) return;
    this.lastVoiceAt = now;

    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'zh-CN';
      utter.rate = rate;
      utter.volume = 0.88;
      const zhVoice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith('zh'));
      if (zhVoice) utter.voice = zhVoice;
      synth.speak(utter);
    } catch {
      // Gracefully ignore in WebViews where SpeechSynthesis is unavailable
    }
  }
}

export const audioEngine = new SanguoshaAudioEngine();
