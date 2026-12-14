/**
 * Physical-modeling Web Audio synthesizer for the Burmese Saung-gauk (စောင်းကောက်).
 *
 * Instead of static oscillators (which sound like piano/organ), every pluck runs a
 * sample-accurate Extended Karplus-Strong digital waveguide simulating:
 *  1. Finger/flesh triangular string displacement + pluck-position comb filtering (β)
 *  2. Low-tension silk/nylon string pitch bloom (initial tension stretch relaxing ~85ms)
 *  3. Zero-phase 3-tap silk-string high-frequency damping loop (warm, liquid decay)
 *  4. Stretched deerskin soundboard (thayay) membrane thump + 4-soundhole boat cavity formants
 *  5. Authentic left-hand Ateik stopped-string damping & real-time pitch bend / vibrato
 */

interface ActiveVoice {
  stringIndex: number;
  source: AudioBufferSourceNode;
  envGain: GainNode;
  lfo: OscillatorNode;
  lfoGain: GainNode;
  startedAt: number;
  duration: number;
}

/**
 * Creates a 0.5-second silent PCM WAV Blob URL at runtime so a looping <audio playsinline>
 * element keeps iOS Safari in the 'playback' audio category (audible even when the iPhone
 * side mute/ringer switch is enabled) without ending after 0.02ms.
 */
function createSilentWavBlobUrl(): string {
  const sampleRate = 8000;
  const numSamples = 4000; // 0.5s of silence
  const buffer = new ArrayBuffer(44 + numSamples);
  const view = new DataView(buffer);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples, true);
  writeStr(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true); // 8-bit unsigned PCM
  writeStr(36, 'data');
  view.setUint32(40, numSamples, true);
  // 128 = zero amplitude in 8-bit unsigned PCM
  new Uint8Array(buffer, 44).fill(128);
  return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
}

export class SaungAudioEngine {
  private ctx: AudioContext | null = null;
  private bodyInput: GainNode | null = null;
  private voices: Map<number, ActiveVoice> = new Map();
  private globalBendCents = 0;
  private globalVibrato = false;
  private mobileUnlocked = false;
  private silentAudioEl: HTMLAudioElement | null = null;
  private silentWavUrl: string | null = null;

  /**
   * Unlocks Web Audio on iOS Safari, Android Chrome, and in-app browsers.
   * Sets navigator.audioSession.type = 'playback' (iOS 17+) and runs a silent
   * looping <audio playsinline> keepalive (iOS 14-16 & webviews) so the harp is
   * audible even when the iPhone hardware mute/ringer switch is on silent.
   */
  public unlockFromGesture(): Promise<boolean> {
    // 1. iOS 17+ Safari Audio Session API -> bypasses hardware silent switch
    try {
      const nav = navigator as unknown as { audioSession?: { type: string } };
      if (nav.audioSession && nav.audioSession.type !== 'playback') {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // Ignore on browsers without audioSession
    }

    // 2. Keep a silent <audio loop playsinline> playing while tab is visible (iOS mute-switch bypass)
    if (!this.mobileUnlocked || (this.silentAudioEl && this.silentAudioEl.paused)) {
      try {
        if (!this.silentAudioEl) {
          this.silentWavUrl = createSilentWavBlobUrl();
          const el = document.createElement('audio');
          el.setAttribute('playsinline', '');
          el.setAttribute('webkit-playsinline', '');
          el.loop = true;
          el.preload = 'auto';
          el.volume = 0.01;
          el.src = this.silentWavUrl;
          this.silentAudioEl = el;
        }
        const playPromise = this.silentAudioEl.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              this.mobileUnlocked = true;
            })
            .catch(() => {
              // Will retry on next gesture (e.g. touchend / click)
            });
        } else {
          this.mobileUnlocked = true;
        }
      } catch {
        // Ignore
      }
    }

    // 3. Create AudioContext if needed
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return Promise.resolve(false);
      this.ctx = new AudioCtx();
      this.setupResonatorGraph(this.ctx);
    }

    // 4. Resume if 'suspended' OR iOS-specific 'interrupted' state
    const ctx = this.ctx;
    const kickSilentWebAudio = () => {
      try {
        const silentBuf = ctx.createBuffer(1, 1, ctx.sampleRate);
        const src = ctx.createBufferSource();
        src.buffer = silentBuf;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        // Ignore
      }
    };

    if ((ctx.state as string) !== 'running') {
      kickSilentWebAudio();
      return ctx
        .resume()
        .then(() => {
          kickSilentWebAudio();
          return ctx.state === 'running';
        })
        .catch(() => ctx.state === 'running');
    }

    return Promise.resolve(true);
  }

  public pauseKeepalive(): void {
    try {
      this.silentAudioEl?.pause();
    } catch {
      // Ignore
    }
  }

  public ensureStarted(): boolean {
    void this.unlockFromGesture();
    return this.ctx !== null && this.ctx.state === 'running';
  }

  public isRunning(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  /**
   * Models the hollow padauk-wood boat resonator (byat) and taut vermilion deerskin
   * soundboard (thayay) with 4 circular soundholes.
   */
  private setupResonatorGraph(ctx: AudioContext): void {
    this.bodyInput = ctx.createGain();
    this.bodyInput.gain.value = 1.0;

    // 1. Sub-rumble cleanup below boat cavity
    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 72;
    highpass.Q.value = 0.7;

    // 2. Boat air-cavity Helmholtz resonance (4 circular soundholes)
    const helmholtz = ctx.createBiquadFilter();
    helmholtz.type = 'peaking';
    helmholtz.frequency.value = 192;
    helmholtz.Q.value = 2.6;
    helmholtz.gain.value = 4.6;

    // 3. Stretched deerskin membrane fundamental resonance (hollow, slightly woody)
    const deerskinBody = ctx.createBiquadFilter();
    deerskinBody.type = 'peaking';
    deerskinBody.frequency.value = 465;
    deerskinBody.Q.value = 2.1;
    deerskinBody.gain.value = 3.4;

    // 4. Mid-cavity hollow scoop (reduces piano-like boxy upper-midrange)
    const hollowDip = ctx.createBiquadFilter();
    hollowDip.type = 'peaking';
    hollowDip.frequency.value = 760;
    hollowDip.Q.value = 1.6;
    hollowDip.gain.value = -2.2;

    // 5. Delicate silk-pluck vocal nasal formant
    const vocalFormant = ctx.createBiquadFilter();
    vocalFormant.type = 'peaking';
    vocalFormant.frequency.value = 1320;
    vocalFormant.Q.value = 2.0;
    vocalFormant.gain.value = 2.4;

    // 6. Silk string natural high-frequency warmth (no metallic piano ping)
    const silkShelf = ctx.createBiquadFilter();
    silkShelf.type = 'highshelf';
    silkShelf.frequency.value = 3100;
    silkShelf.gain.value = -6.0;

    // 7. Intimate wooden teak room impulse response (short warm early reflections)
    const convolver = ctx.createConvolver();
    convolver.buffer = this.createTeakRoomImpulse(ctx, 1.55, 3.4);

    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.88;

    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.22;

    // Gentle master dynamics so lush arpeggios stay intimate and clean
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -12;
    compressor.knee.value = 16;
    compressor.ratio.value = 3.2;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.14;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.92;

    this.bodyInput.connect(highpass);
    highpass.connect(helmholtz);
    helmholtz.connect(deerskinBody);
    deerskinBody.connect(hollowDip);
    hollowDip.connect(vocalFormant);
    vocalFormant.connect(silkShelf);

    silkShelf.connect(dryGain);
    silkShelf.connect(convolver);
    convolver.connect(wetGain);

    dryGain.connect(compressor);
    wetGain.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);
  }

  private createTeakRoomImpulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * seconds);
    const impulse = ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp1 = 0;
      let lp2 = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const white = Math.random() * 2 - 1;
        // Double wooden low-pass smoothing for warm intimate pavilion acoustics
        lp1 = lp1 * 0.72 + white * 0.28;
        lp2 = lp2 * 0.65 + lp1 * 0.35;
        // Subtle early reflections in first 45ms
        const earlyBoost = i < rate * 0.045 ? 1.35 : 1.0;
        data[i] = lp2 * Math.pow(1 - t, decay) * earlyBoost;
      }
    }
    return impulse;
  }

  /**
   * Synthesizes a single physical plucked silk-string waveform via Extended Karplus-Strong
   * with fractional delay, tension-relaxation pitch droop, pluck-position comb filtering,
   * and deerskin membrane impact transient.
   */
  private synthesizeSaungStringBuffer(params: {
    sampleRate: number;
    frequency: number;
    stringIndex: number;
    isStopped: boolean;
    isDamped: boolean;
    finger: 'Thumb' | 'Index';
    velocity: number;
  }): AudioBuffer {
    const { sampleRate, frequency, stringIndex, isStopped, isDamped, finger, velocity } = params;

    // Authentic silk/nylon saung sustain: warm, liquid, singing (bass ~3.1s, treble ~1.65s)
    const registerNorm = 1 - stringIndex / 15; // 1.0 bass -> 0.0 treble
    const baseDuration = 1.65 + registerNorm * 1.45;
    const duration = isDamped ? 0.28 : isStopped ? baseDuration * 0.68 : baseDuration;
    const totalSamples = Math.floor(sampleRate * duration);

    const buffer = this.ctx!.createBuffer(1, totalSamples, sampleRate);
    const out = buffer.getChannelData(0);

    const exactPeriod = sampleRate / frequency;
    const maxDelay = Math.ceil(exactPeriod) + 12;
    const ring = new Float32Array(maxDelay);

    // 1. Build organic finger-pluck excitation:
    //    Combine a soft triangular string-pull displacement with smoothed fleshy noise.
    const excLen = Math.max(8, Math.round(exactPeriod));
    const rawExc = new Float32Array(excLen);
    const exc = new Float32Array(excLen);

    // Pluck position β along string (higher on thumb bass -> rounder & more hollow!)
    const baseBeta = isStopped ? 0.21 : finger === 'Thumb' ? 0.35 : 0.26;
    const beta = Math.min(0.45, Math.max(0.14, baseBeta + (Math.random() - 0.5) * 0.035));
    const apex = Math.max(1, Math.round(excLen * beta));

    // Smooth noise burst (flesh/nail release texture, filtered so it's silky, not metallic)
    let smoothNoise = 0;
    const noiseSmooth = isStopped ? 0.62 : finger === 'Thumb' ? 0.78 : 0.68;
    for (let i = 0; i < excLen; i++) {
      // Physical triangular kink from pulling and releasing the silk string
      const tri = i < apex ? i / apex : (excLen - i) / Math.max(1, excLen - apex);
      const centeredTri = (tri - 0.5) * 2.0;

      const white = Math.random() * 2 - 1;
      smoothNoise = smoothNoise * noiseSmooth + white * (1 - noiseSmooth);

      // Blend triangular harp body with silk-pluck texture
      rawExc[i] = centeredTri * 0.6 + smoothNoise * (isStopped ? 0.5 : 0.44);
    }

    // Apply pluck-position comb filter: exc[i] = raw[i] - 0.68 * raw[(i + offset) % excLen]
    // This creates the unmistakable hollow liquid harp harmonic notches!
    const combOffset = Math.max(1, Math.round(excLen * beta));
    let mean = 0;
    for (let i = 0; i < excLen; i++) {
      const comb = rawExc[i] - 0.68 * rawExc[(i + combOffset) % excLen];
      exc[i] = comb;
      mean += comb;
    }
    mean /= excLen;

    // Normalize & DC-remove excitation
    let peak = 0.0001;
    for (let i = 0; i < excLen; i++) {
      exc[i] -= mean;
      const a = Math.abs(exc[i]);
      if (a > peak) peak = a;
    }
    const excGain = (0.8 * velocity) / peak;
    for (let i = 0; i < excLen; i++) {
      exc[i] *= excGain;
    }

    // 2. Waveguide physical parameters:
    //    Low-tension silk pitch bloom: starts slightly sharp and settles down organically!
    const droopCents = isStopped
      ? 14 + registerNorm * 10
      : (finger === 'Thumb' ? 24 : 16) + registerNorm * 16;
    const droopRatio = Math.pow(2, droopCents / 1200) - 1;
    const droopTauSamples = sampleRate * (0.055 + registerNorm * 0.035);

    // Zero-phase 3-tap silk-string smoothing weight (strictly <= 0.24 for monotonic lowpass):
    // Higher alpha = faster high-harmonic absorption = silkier, less piano-like!
    const silkDampAlpha = isDamped
      ? 0.23
      : isStopped
        ? Math.min(0.22, 0.16 + (1 - registerNorm) * 0.04)
        : Math.min(0.2, 0.12 + (1 - registerNorm) * 0.06);

    // Compensate fundamental attenuation of the 3-tap filter so treble strings sing
    // smoothly at their exact target decay while upper harmonics still melt away into silk!
    const omega0 = (2 * Math.PI * frequency) / sampleRate;
    const filterFundGain = 1 - 2 * silkDampAlpha * (1 - Math.cos(omega0));
    const targetT60 = isDamped ? 0.26 : isStopped ? duration * 0.95 : duration * 1.15;
    const periodsInT60 = Math.max(8, targetT60 * frequency);
    const desiredPeriodLoss = Math.pow(0.0015, 1 / periodsInT60);
    const loopLoss = Math.min(0.9993, desiredPeriodLoss / Math.max(0.95, filterFundGain));

    // 3. Deerskin drumhead (thayay) coupling thump at pluck onset
    const skinFreq1 = 185 + (1 - registerNorm) * 45;
    const skinFreq2 = 430 + (1 - registerNorm) * 90;
    const skinAmp = (isStopped ? 0.055 : 0.105) * (0.65 + registerNorm * 0.5) * velocity;

    // Subtle nail/thumbnail contact click (very brief, adds realism without sounding percussive)
    const nailFreq = isStopped ? 2100 : finger === 'Index' ? 2550 : 1650;
    const nailAmp = (isStopped ? 0.065 : finger === 'Index' ? 0.046 : 0.028) * velocity;

    // 4. Run the Extended Karplus-Strong waveguide loop
    let writeIdx = 0;
    const attackSamples = Math.max(12, Math.floor(sampleRate * (finger === 'Thumb' ? 0.0055 : 0.0032)));
    const fadeOutSamples = Math.floor(sampleRate * 0.06);

    for (let n = 0; n < totalSamples; n++) {
      let sample: number;

      if (n < excLen) {
        // Seed the delay ring during the first period
        sample = exc[n];
        ring[writeIdx] = sample;
      } else {
        // Instantaneous period stretches slightly shorter at pluck onset (higher pitch),
        // relaxing back to exactPeriod over ~85ms
        const instantDroop = droopRatio * Math.exp(-n / droopTauSamples);
        const currentPeriod = exactPeriod / (1 + instantDroop);

        // Fractional delay read position with linear interpolation
        let readPos = writeIdx - currentPeriod;
        while (readPos < 0) readPos += maxDelay;
        const idx0 = Math.floor(readPos) % maxDelay;
        const idx1 = (idx0 + 1) % maxDelay;
        const idxPrev = (idx0 - 1 + maxDelay) % maxDelay;
        const idx2 = (idx0 + 2) % maxDelay;
        const frac = readPos - Math.floor(readPos);

        // Interpolated center sample & immediate neighbors for zero-phase 3-tap silk filter
        const sCurr = ring[idx0] + frac * (ring[idx1] - ring[idx0]);
        const sPrev = ring[idxPrev] + frac * (ring[idx0] - ring[idxPrev]);
        const sNext = ring[idx1] + frac * (ring[idx2] - ring[idx1]);

        // Symmetric 3-tap filter adds ZERO phase delay (keeps microtonal tuning 100% exact!)
        sample = ((1 - 2 * silkDampAlpha) * sCurr + silkDampAlpha * (sPrev + sNext)) * loopLoss;
        ring[writeIdx] = sample;
      }

      // Add brief deerskin membrane resonance + fingernail release nuance
      const tSec = n / sampleRate;
      if (tSec < 0.065) {
        const skinEnv = Math.exp(-tSec / 0.016) * Math.min(1, tSec / 0.002);
        const skin =
          (Math.sin(2 * Math.PI * skinFreq1 * tSec) * 0.72 +
            Math.sin(2 * Math.PI * skinFreq2 * tSec) * 0.28) *
          skinEnv *
          skinAmp;
        sample += skin;
      }
      if (tSec < 0.014) {
        const nailEnv = Math.exp(-tSec / 0.0025);
        sample += Math.sin(2 * Math.PI * nailFreq * tSec) * nailEnv * nailAmp;
      }

      // Soft finger-release attack ramp (avoids harsh electronic click)
      if (n < attackSamples) {
        const a = n / attackSamples;
        sample *= a * a;
      }

      // Clean tail fade-out
      const remaining = totalSamples - 1 - n;
      if (remaining < fadeOutSamples) {
        sample *= remaining / fadeOutSamples;
      }

      out[n] = sample;
      writeIdx = (writeIdx + 1) % maxDelay;
    }

    return buffer;
  }

  public pluck(params: {
    stringIndex: number;
    frequency: number;
    isStopped: boolean;
    isDamped: boolean;
    finger: 'Thumb' | 'Index';
    velocity?: number;
  }): void {
    const unlockPromise = this.unlockFromGesture();
    if (!this.ctx || !this.bodyInput) return;

    // On mobile first tap, wait for AudioContext.resume() before starting the voice
    // so the very first plucked note is never silently dropped!
    if ((this.ctx.state as string) !== 'running') {
      void unlockPromise.then(() => {
        if (this.ctx && this.bodyInput && this.ctx.state === 'running') {
          this.schedulePluckVoice(params);
        }
      });
      return;
    }

    this.schedulePluckVoice(params);
  }

  private schedulePluckVoice(params: {
    stringIndex: number;
    frequency: number;
    isStopped: boolean;
    isDamped: boolean;
    finger: 'Thumb' | 'Index';
    velocity?: number;
  }): void {
    if (!this.ctx || !this.bodyInput) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const { stringIndex, frequency, isStopped, isDamped, finger } = params;
    const velocity = params.velocity ?? 0.9;

    // Re-plucking a ringing string softly damps its previous vibration (physical string behavior)
    const existing = this.voices.get(stringIndex);
    if (existing) {
      this.fadeOutVoice(existing, 0.03);
    }

    const stringBuffer = this.synthesizeSaungStringBuffer({
      sampleRate: ctx.sampleRate,
      frequency,
      stringIndex,
      isStopped,
      isDamped,
      finger,
      velocity,
    });

    const source = ctx.createBufferSource();
    source.buffer = stringBuffer;
    if (source.detune) {
      source.detune.setValueAtTime(this.globalBendCents, now);
    }

    // Expressive finger vibrato LFO routed to BufferSource.detune (guarded for older WebKit)
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.2;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = this.globalVibrato ? 26 : 0;
    lfo.connect(lfoGain);
    if (source.detune) {
      lfoGain.connect(source.detune);
    }

    const envGain = ctx.createGain();
    envGain.gain.setValueAtTime(1.0, now);

    // Safe stereo panner (falls back cleanly on older iOS / in-app webviews)
    let outNode: AudioNode = envGain;
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = -0.38 + (stringIndex / 15) * 0.76;
      envGain.connect(panner);
      outNode = panner;
    }

    source.connect(envGain);
    outNode.connect(this.bodyInput);

    const duration = stringBuffer.duration;
    lfo.start(now);
    lfo.stop(now + duration + 0.05);
    source.start(now);

    const voice: ActiveVoice = {
      stringIndex,
      source,
      envGain,
      lfo,
      lfoGain,
      startedAt: now,
      duration,
    };
    this.voices.set(stringIndex, voice);

    source.onended = () => {
      if (this.voices.get(stringIndex) === voice) {
        this.voices.delete(stringIndex);
      }
    };
  }

  /**
   * Real-time left-hand pitch bend on currently vibrating strings
   * (press & hold Bend key after plucking for Burmese vocal glide).
   */
  public setLiveBend(cents: number): void {
    this.globalBendCents = cents;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const voice of this.voices.values()) {
      if (voice.source.detune) {
        voice.source.detune.cancelScheduledValues(now);
        voice.source.detune.setTargetAtTime(cents, now, 0.042);
      }
    }
  }

  public setLiveVibrato(enabled: boolean): void {
    this.globalVibrato = enabled;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const voice of this.voices.values()) {
      voice.lfoGain.gain.cancelScheduledValues(now);
      voice.lfoGain.gain.setTargetAtTime(enabled ? 26 : 0, now, 0.04);
    }
  }

  public dampAll(): void {
    for (const voice of this.voices.values()) {
      this.fadeOutVoice(voice, 0.075);
    }
    this.voices.clear();
  }

  private fadeOutVoice(voice: ActiveVoice, fadeSec: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    try {
      voice.envGain.gain.cancelScheduledValues(now);
      voice.envGain.gain.setValueAtTime(Math.max(0.0005, voice.envGain.gain.value), now);
      voice.envGain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
      voice.source.stop(now + fadeSec + 0.02);
      voice.lfo.stop(now + fadeSec + 0.02);
    } catch {
      // Already stopped
    }
  }

  /** Returns normalized energy [0..1] for each of the 16 strings for live meters */
  public getStringEnergies(): number[] {
    const out = new Array<number>(16).fill(0);
    if (!this.ctx) return out;
    const now = this.ctx.currentTime;
    for (const [idx, voice] of this.voices.entries()) {
      const elapsed = now - voice.startedAt;
      if (elapsed >= 0 && elapsed < voice.duration) {
        const norm = 1 - elapsed / voice.duration;
        out[idx] = Math.pow(norm, 1.6);
      }
    }
    return out;
  }
}
