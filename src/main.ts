import './styles.css';
import {
  SAUNG_MODES,
  KEYMAPS,
  DEMO_SONGS,
  computeEffectivePitch,
  toBurmeseDigits,
  getBurmesePitchInfo,
  type SaungModeId,
  type IntonationId,
  type KeymapId,
  type LeftHandAction,
  type DemoSongId,
} from './saungConfig';
import { SaungAudioEngine } from './audioEngine';
import { SaungScene, type CameraPreset } from './saungScene';

class SaungApp {
  private modeId: SaungModeId = 'hnyin-lon';
  private intonation: IntonationId = 'burmese';
  private keymapId: KeymapId = 'two-hand';

  private audio = new SaungAudioEngine();
  private scene: SaungScene;

  // Currently held left-hand actions
  private activeModifiers = new Set<LeftHandAction>();
  private pressedStringKeys = new Set<string>();
  private stringStoppedState = new Array<boolean>(16).fill(false);

  // Demo playback state
  private selectedDemoId: DemoSongId = 'myanma-seik-yin';
  private demoTimers: number[] = [];
  private isDemoPlaying = false;

  // DOM references
  private hudDot = document.getElementById('hud-dot')!;
  private hudNote = document.getElementById('hud-note')!;
  private hudBurmese = document.getElementById('hud-burmese')!;
  private hudFreq = document.getElementById('hud-freq')!;
  private hudRightBox = document.getElementById('hud-right-hand')!;
  private hudRightVal = document.getElementById('hud-right-val')!;
  private hudRightSub = document.getElementById('hud-right-sub')!;
  private hudLeftBox = document.getElementById('hud-left-hand')!;
  private hudLeftVal = document.getElementById('hud-left-val')!;
  private hudLeftSub = document.getElementById('hud-left-sub')!;
  private hudActiveCount = document.getElementById('hud-active-count')!;
  private hudModeDesc = document.getElementById('hud-mode-desc')!;
  private stringBarsEl = document.getElementById('string-bars')!;
  private noteTrailEl = document.getElementById('note-trail')!;
  private keyboardLayoutEl = document.getElementById('keyboard-layout')!;
  private deckTipEl = document.getElementById('deck-tip')!;
  private audioBannerEl = document.getElementById('audio-banner')!;
  private demoSelect = document.getElementById('demo-select') as HTMLSelectElement;
  private demoBtn = document.getElementById('demo-btn') as HTMLButtonElement;
  private demoCaptionEl = document.getElementById('demo-caption')!;
  private demoCaptionText = document.getElementById('demo-caption-text')!;

  private stringBarCols: HTMLElement[] = [];
  private stringBarFills: HTMLElement[] = [];
  private keycapByCode = new Map<string, HTMLElement>();
  private keycapByStringIdx = new Map<number, HTMLElement>();
  private keycapByAction = new Map<LeftHandAction, HTMLElement[]>();
  private noteHistory: Array<{ text: string; stopped: boolean }> = [];
  private hudFlashTimer = 0;

  constructor() {
    const canvasWrap = document.getElementById('canvas-wrap')!;
    this.scene = new SaungScene(canvasWrap, this.getCurrentMode().strings, (stringIndex) => {
      this.pluckString(stringIndex);
    });

    this.buildStringMonitorBars();
    this.renderKeyboardDeck();
    this.bindMobileAudioUnlock();
    this.bindControls();
    this.bindKeyboardEvents();
    this.startMeterLoop();
  }

  /**
   * Ensures Web Audio and iOS playback audio session unlock reliably on the very
   * first touch/click/key gesture (including after returning from background/lockscreen).
   */
  private bindMobileAudioUnlock(): void {
    const unlock = () => {
      void this.audio.unlockFromGesture().then((running) => {
        if (running) {
          this.dismissAudioBanner();
        }
      });
    };
    window.addEventListener('touchstart', unlock, { capture: true, passive: true });
    window.addEventListener('touchend', unlock, { capture: true, passive: true });
    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('click', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void this.audio.unlockFromGesture();
      } else {
        this.audio.pauseKeepalive();
      }
    });
  }

  private getCurrentMode() {
    return SAUNG_MODES[this.modeId];
  }

  private getCurrentKeymap() {
    return KEYMAPS[this.keymapId];
  }

  private getActiveStopSemitones(): number {
    if (this.activeModifiers.has('stop2')) return 2;
    if (this.activeModifiers.has('stop1')) return 1;
    return 0;
  }

  private dismissAudioBanner(): void {
    if (!this.audioBannerEl.classList.contains('hidden')) {
      this.audioBannerEl.classList.add('hidden');
    }
  }

  private buildStringMonitorBars(): void {
    this.stringBarsEl.innerHTML = '';
    this.stringBarCols = [];
    this.stringBarFills = [];
    const specs = this.getCurrentMode().strings;

    for (let i = 0; i < 16; i++) {
      const col = document.createElement('div');
      col.className = 'string-bar-col' + (specs[i].isTonic ? ' tonic' : '');
      col.title = `String ${specs[i].stringNumber} (${specs[i].note}) — Click to pluck`;

      const fill = document.createElement('div');
      fill.className = 'string-bar-fill';

      const num = document.createElement('span');
      num.className = 'string-bar-num';
      num.textContent = String(specs[i].stringNumber);

      col.appendChild(fill);
      col.appendChild(num);
      col.addEventListener('pointerdown', () => this.pluckString(i));

      this.stringBarsEl.appendChild(col);
      this.stringBarCols.push(col);
      this.stringBarFills.push(fill);
    }
  }

  private renderKeyboardDeck(): void {
    const mode = this.getCurrentMode();
    const keymap = this.getCurrentKeymap();
    const stopSemi = this.getActiveStopSemitones();

    this.deckTipEl.innerHTML = keymap.tipHtml;
    this.hudModeDesc.textContent = `${mode.burmeseScript} · ${mode.name}`;

    this.keyboardLayoutEl.innerHTML = '';
    this.keycapByCode.clear();
    this.keycapByStringIdx.clear();
    this.keycapByAction.clear();

    // LEFT HAND ZONE (Stopping, Bending, Vibrato, Dampening, Sweeps)
    const lhZone = document.createElement('div');
    lhZone.className = 'hand-zone';
    lhZone.innerHTML = `<div class="hand-zone-title"><span class="mm-sans">ဘယ်လက် · Left Hand</span><span>အတိတ် နှင့် အသံဆွဲ</span></div>`;

    const lhGrid = document.createElement('div');
    lhGrid.className = 'lh-grid';

    for (const item of keymap.visualLayout.leftHand) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `keycap lh-key${item.wide ? ' wide' : ''}`;
      btn.dataset.code = item.code;
      btn.dataset.action = item.action;

      if (item.wide) {
        btn.innerHTML = `
          <span class="kc-key">${item.label}</span>
          <span class="kc-note mm-sans" style="font-size:12px">${item.title}</span>
          <span class="kc-sub">${item.sub}</span>
        `;
      } else {
        btn.innerHTML = `
          <div class="kc-top">
            <span class="kc-key">${item.label}</span>
            <span class="kc-str">${item.sub}</span>
          </div>
          <div class="kc-bottom">
            <span class="kc-note mm-sans" style="font-size:12px">${item.title}</span>
          </div>
        `;
      }

      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.engageModifier(item.action);
      });
      btn.addEventListener('pointerup', () => this.releaseModifier(item.action));
      btn.addEventListener('pointercancel', () => this.releaseModifier(item.action));
      btn.addEventListener('pointerleave', () => {
        if (this.activeModifiers.has(item.action)) {
          this.releaseModifier(item.action);
        }
      });

      lhGrid.appendChild(btn);
      this.keycapByCode.set(item.code, btn);
      const arr = this.keycapByAction.get(item.action) ?? [];
      arr.push(btn);
      this.keycapByAction.set(item.action, arr);
    }

    lhZone.appendChild(lhGrid);
    this.keyboardLayoutEl.appendChild(lhZone);

    // RIGHT HAND ZONE (16 Strings Mapped to Physical Rows)
    const rhZone = document.createElement('div');
    rhZone.className = 'hand-zone';
    rhZone.innerHTML = `<div class="hand-zone-title"><span class="mm-sans">ညာလက် · ၁၆-ကြိုး (Right Hand)</span><span class="mm-sans">${mode.burmeseScript} (${mode.name}) · ${mode.subtitle}</span></div>`;

    const rhRows = document.createElement('div');
    rhRows.className = 'rh-rows';

    for (const row of keymap.visualLayout.rightRows) {
      const rowEl = document.createElement('div');
      rowEl.className = 'rh-row';

      const lbl = document.createElement('div');
      lbl.className = 'rh-row-label mm-sans';
      lbl.textContent = row.rowTitle;

      const keysWrap = document.createElement('div');
      keysWrap.className = 'rh-row-keys';

      for (const k of row.keys) {
        const spec = mode.strings[k.stringIndex];
        const eff = computeEffectivePitch(spec, this.intonation, stopSemi, 0);
        const effMm = getBurmesePitchInfo(eff.noteLabel);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `keycap reg-${spec.register}${spec.isTonic ? ' is-tonic' : ''}${stopSemi > 0 ? ' stop-preview' : ''}`;
        btn.dataset.code = k.code;
        btn.dataset.stringIndex = String(k.stringIndex);

        btn.innerHTML = `
          <div class="kc-top">
            <span class="kc-key">${k.label}</span>
            <span class="kc-str mm-sans">ကြိုး ${toBurmeseDigits(spec.stringNumber)}</span>
          </div>
          <div class="kc-bottom">
            <span class="kc-note">${eff.noteLabel}</span>
            <span class="kc-sub">${effMm.script || spec.burmeseScript}</span>
          </div>
        `;

        btn.addEventListener('pointerdown', () => {
          this.pluckString(k.stringIndex);
        });

        keysWrap.appendChild(btn);
        this.keycapByCode.set(k.code, btn);
        this.keycapByStringIdx.set(k.stringIndex, btn);
      }

      rowEl.appendChild(lbl);
      rowEl.appendChild(keysWrap);
      rhRows.appendChild(rowEl);
    }

    rhZone.appendChild(rhRows);
    this.keyboardLayoutEl.appendChild(rhZone);
    this.syncModifierVisuals();
  }

  /**
   * Dynamically updates all 16 string keycap note labels whenever Left-Hand Stop (+1 / +2)
   * is held or released, so you immediately see the stopped pitches (e.g. E4 -> F4)!
   */
  private refreshKeycapPitchPreviews(): void {
    const mode = this.getCurrentMode();
    const stopSemi = this.getActiveStopSemitones();

    for (let i = 0; i < 16; i++) {
      const btn = this.keycapByStringIdx.get(i);
      if (!btn) continue;
      const spec = mode.strings[i];
      const eff = computeEffectivePitch(spec, this.intonation, stopSemi, 0);
      const effMm = getBurmesePitchInfo(eff.noteLabel);
      const noteEl = btn.querySelector('.kc-note');
      const subEl = btn.querySelector('.kc-sub');
      if (noteEl) {
        noteEl.textContent = eff.noteLabel;
      }
      if (subEl) {
        subEl.textContent = effMm.script || spec.burmeseScript;
      }
      btn.classList.toggle('stop-preview', stopSemi > 0);
    }
  }

  private syncModifierVisuals(): void {
    for (const [action, els] of this.keycapByAction.entries()) {
      const isOn = this.activeModifiers.has(action);
      for (const el of els) {
        el.classList.toggle('active', isOn);
      }
    }

    // Update Left-Hand HUD panel immediately when modifiers are held
    const stopSemi = this.getActiveStopSemitones();
    const isBend = this.activeModifiers.has('bend');
    const isVib = this.activeModifiers.has('vibrato');
    const isDamp = this.activeModifiers.has('damp');

    const lhEngaged = stopSemi > 0 || isBend || isVib || isDamp;
    this.hudLeftBox.classList.toggle('active-lh', lhEngaged);

    if (isDamp) {
      this.hudLeftVal.textContent = 'အသံပိတ် · Dampen';
      this.hudLeftSub.textContent = 'ဘယ်လက်ဝါးဖြင့် အသံပိတ်ခြင်း';
    } else if (stopSemi === 2) {
      this.hudLeftVal.textContent = 'အတိတ် (+၂) · Stop';
      this.hudLeftSub.textContent = 'ဘယ်လက်မဖိ · whole tone up';
    } else if (stopSemi === 1) {
      this.hudLeftVal.textContent = 'အတိတ် (+၁) · Stop';
      this.hudLeftSub.textContent = 'ဘယ်လက်သည်းဖိ · semitone up';
    } else if (isBend) {
      this.hudLeftVal.textContent = 'အသံဆွဲ · Bend';
      this.hudLeftSub.textContent = 'လည်တံနောက်မှ အသံဆွဲခြင်း';
    } else if (isVib) {
      this.hudLeftVal.textContent = 'တုန်ခါသံ · Vibrato';
      this.hudLeftSub.textContent = 'အသံတုန်ခါအောင် လှုပ်ခြင်း';
    } else {
      this.hudLeftVal.textContent = 'လွတ်ကြိုး · Open';
      this.hudLeftSub.textContent = 'ကြိုးအပြည့် တုန်ခါသံ';
    }
  }

  private engageModifier(action: LeftHandAction): void {
    this.audio.ensureStarted();
    this.dismissAudioBanner();

    if (action === 'sweepUp') {
      this.triggerArpeggioSweep(false);
      this.flashActionKey(action);
      return;
    }
    if (action === 'sweepDown') {
      this.triggerArpeggioSweep(true);
      this.flashActionKey(action);
      return;
    }

    this.activeModifiers.add(action);

    if (action === 'damp') {
      this.audio.dampAll();
      this.scene.dampAll();
    } else if (action === 'bend') {
      this.audio.setLiveBend(70);
      this.scene.setGlobalBend(true);
    } else if (action === 'vibrato') {
      this.audio.setLiveVibrato(true);
      this.scene.setGlobalVibrato(true);
    }

    this.refreshKeycapPitchPreviews();
    this.syncModifierVisuals();
  }

  private releaseModifier(action: LeftHandAction): void {
    this.activeModifiers.delete(action);

    if (action === 'bend') {
      this.audio.setLiveBend(0);
      this.scene.setGlobalBend(false);
    } else if (action === 'vibrato') {
      this.audio.setLiveVibrato(false);
      this.scene.setGlobalVibrato(false);
    }

    this.refreshKeycapPitchPreviews();
    this.syncModifierVisuals();
  }

  private flashActionKey(action: LeftHandAction): void {
    const els = this.keycapByAction.get(action) ?? [];
    for (const el of els) el.classList.add('active');
    window.setTimeout(() => {
      for (const el of els) el.classList.remove('active');
    }, 180);
  }

  private triggerArpeggioSweep(descending: boolean): void {
    const order = descending
      ? [15, 14, 13, 12, 10, 9, 8, 7, 5, 4, 2, 0]
      : [0, 2, 4, 5, 7, 8, 9, 10, 12, 13, 14, 15];
    order.forEach((strIdx, step) => {
      window.setTimeout(() => {
        this.pluckString(strIdx, { velocity: 0.72 });
      }, step * 48);
    });
  }

  public pluckString(
    stringIndex: number,
    overrides?: {
      stopSemitones?: number;
      bend?: boolean;
      vibrato?: boolean;
      velocity?: number;
    }
  ): void {
    const mode = this.getCurrentMode();
    const spec = mode.strings[stringIndex];
    if (!spec) return;

    this.audio.ensureStarted();
    this.dismissAudioBanner();

    const stopSemitones = overrides?.stopSemitones ?? this.getActiveStopSemitones();
    const isBend = overrides?.bend ?? this.activeModifiers.has('bend');
    const isDamped = this.activeModifiers.has('damp');

    const pitch = computeEffectivePitch(spec, this.intonation, stopSemitones, 0);
    this.stringStoppedState[stringIndex] = pitch.isStopped || isBend;

    // 1. Trigger Web Audio silk-string synthesis
    this.audio.pluck({
      stringIndex,
      frequency: pitch.frequency,
      isStopped: pitch.isStopped,
      isDamped,
      finger: spec.rightHandFinger,
      velocity: overrides?.velocity ?? 0.9,
    });

    if (overrides?.bend) {
      this.audio.setLiveBend(72);
      this.scene.setGlobalBend(true);
      window.setTimeout(() => {
        if (!this.activeModifiers.has('bend')) {
          this.audio.setLiveBend(0);
          this.scene.setGlobalBend(false);
        }
      }, 340);
    }

    if (overrides?.vibrato) {
      this.audio.setLiveVibrato(true);
      this.scene.setGlobalVibrato(true);
      window.setTimeout(() => {
        if (!this.activeModifiers.has('vibrato')) {
          this.audio.setLiveVibrato(false);
          this.scene.setGlobalVibrato(false);
        }
      }, 480);
    }

    // 2. Trigger 3D Three.js string vibration, tassels, ripples & hand indicators
    this.scene.triggerPluck({
      stringIndex,
      stopSemitones,
      isBend,
      finger: spec.rightHandFinger,
    });

    // 3. Light up the corresponding keycap on the keyboard deck
    const keycap = this.keycapByStringIdx.get(stringIndex);
    if (keycap) {
      keycap.classList.add('active');
      keycap.classList.toggle('stopped-pluck', pitch.isStopped || isBend);
      window.setTimeout(() => {
        const keyCode = keycap.dataset.code;
        if (!keyCode || !this.pressedStringKeys.has(keyCode)) {
          keycap.classList.remove('active', 'stopped-pluck');
        }
      }, 220);
    }

    // 4. Update the "HOW THE SAUNG IS PLAYING" live HUD
    this.updatePlayingHud(spec, pitch, stopSemitones, isBend);
  }

  private updatePlayingHud(
    spec: ReturnType<SaungApp['getCurrentMode']>['strings'][number],
    pitch: ReturnType<typeof computeEffectivePitch>,
    stopSemitones: number,
    isBend: boolean
  ): void {
    const isAltered = pitch.isStopped || isBend;
    this.hudDot.classList.remove('active', 'stopped');
    this.hudDot.classList.add(isAltered ? 'stopped' : 'active');

    this.hudNote.textContent = pitch.noteLabel;
    this.hudNote.classList.toggle('stopped', isAltered);

    const effMm = getBurmesePitchInfo(pitch.noteLabel);
    const stopSuffix =
      stopSemitones === 2
        ? ' · အတိတ် +၂'
        : stopSemitones === 1
          ? ' · အတိတ် +၁'
          : isBend
            ? ' · အသံဆွဲ'
            : '';

    this.hudBurmese.textContent = `${effMm.script || spec.burmeseScript} (${effMm.name})${stopSuffix}`;

    const centsTag =
      this.intonation === 'burmese' && pitch.centsFrom12Tet !== 0
        ? ` · ${pitch.centsFrom12Tet > 0 ? '+' : ''}${pitch.centsFrom12Tet}¢ မြန်မာသံ`
        : ' · 12-TET';
    this.hudFreq.textContent = `ကြိုး ${toBurmeseDigits(spec.stringNumber)} (S${spec.stringNumber}) · ${pitch.frequency.toFixed(1)} Hz${centsTag}`;

    // Right hand technique readout
    this.hudRightBox.classList.add('active-rh');
    this.hudRightVal.textContent =
      spec.rightHandFinger === 'Thumb'
        ? `လက်မခတ် · ကြိုး ${toBurmeseDigits(spec.stringNumber)}`
        : `လက်ညှိုးခတ် · ကြိုး ${toBurmeseDigits(spec.stringNumber)}`;
    this.hudRightSub.textContent =
      spec.rightHandFinger === 'Thumb'
        ? 'Thumb outward (bass)'
        : 'Index inward (treble)';

    // Left hand readout: update for altered plucks AND cleanly reset on open plucks
    if (isAltered) {
      this.hudLeftBox.classList.add('active-lh');
      this.hudLeftVal.textContent =
        stopSemitones === 2
          ? 'အတိတ် (+၂) · Stop'
          : stopSemitones === 1
            ? 'အတိတ် (+၁) · Stop'
            : 'အသံဆွဲ · Bend';
      this.hudLeftSub.textContent = `ကြိုး ${toBurmeseDigits(spec.stringNumber)} ကိုဖိထားခြင်း`;
    } else if (this.activeModifiers.size === 0) {
      this.hudLeftBox.classList.remove('active-lh');
      this.hudLeftVal.textContent = 'လွတ်ကြိုး · Open';
      this.hudLeftSub.textContent = 'ကြိုးအပြည့် တုန်ခါသံ';
    }

    // Add to recent note trail (keep 6 chips so none ever clip)
    const trailLabel = `${pitch.noteLabel}${stopSemitones > 0 ? `+${stopSemitones}` : isBend ? '~' : ''}`;
    this.noteHistory.push({ text: trailLabel, stopped: isAltered });
    if (this.noteHistory.length > 6) {
      this.noteHistory.shift();
    }

    this.noteTrailEl.innerHTML = '';
    for (const entry of this.noteHistory) {
      const chip = document.createElement('span');
      chip.className = `trail-chip${entry.stopped ? ' stopped' : ''}`;
      chip.textContent = entry.text;
      this.noteTrailEl.appendChild(chip);
    }

    window.clearTimeout(this.hudFlashTimer);
    this.hudFlashTimer = window.setTimeout(() => {
      this.hudRightBox.classList.remove('active-rh');
      if (this.activeModifiers.size === 0) {
        this.hudLeftBox.classList.remove('active-lh');
        this.hudDot.classList.remove('active', 'stopped');
      }
    }, 360);
  }

  private switchMode(nextMode: SaungModeId): void {
    if (this.modeId === nextMode) return;
    const prevStrings = this.getCurrentMode().strings;
    this.modeId = nextMode;
    const nextStrings = this.getCurrentMode().strings;

    // Identify which strings actually changed pitch so their tassels animate!
    const retuned: number[] = [];
    for (let i = 0; i < 16; i++) {
      if (prevStrings[i].midi !== nextStrings[i].midi) {
        retuned.push(i);
      }
    }

    document.querySelectorAll('#mode-selector button').forEach((btn) => {
      btn.classList.toggle('active', (btn as HTMLElement).dataset.mode === nextMode);
    });

    this.scene.updateModeColors(nextStrings, retuned);
    this.buildStringMonitorBars();
    this.renderKeyboardDeck();
  }

  private bindControls(): void {
    document.querySelectorAll('#mode-selector button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = (btn as HTMLElement).dataset.mode as SaungModeId;
        this.switchMode(mode);
        (btn as HTMLElement).blur();
      });
    });

    document.querySelectorAll('#intonation-selector button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = (btn as HTMLElement).dataset.intonation as IntonationId;
        this.intonation = val;
        document.querySelectorAll('#intonation-selector button').forEach((b) => {
          b.classList.toggle('active', (b as HTMLElement).dataset.intonation === val);
        });
        (btn as HTMLElement).blur();
      });
    });

    document.querySelectorAll('#keymap-selector button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = (btn as HTMLElement).dataset.keymap as KeymapId;
        this.keymapId = val;
        this.activeModifiers.clear();
        this.pressedStringKeys.clear();
        document.querySelectorAll('#keymap-selector button').forEach((b) => {
          b.classList.toggle('active', (b as HTMLElement).dataset.keymap === val);
        });
        this.renderKeyboardDeck();
        (btn as HTMLElement).blur();
      });
    });

    document.querySelectorAll('.cam-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = (btn as HTMLElement).dataset.cam as CameraPreset;
        this.scene.setCameraPreset(preset);
        document.querySelectorAll('.cam-btn').forEach((b) => {
          b.classList.toggle('active', (b as HTMLElement).dataset.cam === preset);
        });
        (btn as HTMLElement).blur();
      });
    });

    this.demoSelect.addEventListener('change', () => {
      this.selectedDemoId = this.demoSelect.value as DemoSongId;
      this.demoSelect.blur();
      if (this.isDemoPlaying) {
        this.playDemoPhrase();
      }
    });

    this.demoBtn.addEventListener('click', () => {
      this.demoBtn.blur();
      if (this.isDemoPlaying) {
        this.stopDemo(true);
      } else {
        this.playDemoPhrase();
      }
    });
  }

  private bindKeyboardEvents(): void {
    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      // Mode quick-switch on number keys 1..4
      const modeKeys: Record<string, SaungModeId> = {
        Digit1: 'hnyin-lon',
        Digit2: 'auk-pyan',
        Digit3: 'pale',
        Digit4: 'myin-zaing',
      };
      if (modeKeys[e.code]) {
        e.preventDefault();
        this.switchMode(modeKeys[e.code]);
        return;
      }

      const keymap = this.getCurrentKeymap();

      // Left-hand modifier keys
      const modAction = keymap.modifierKeys[e.code];
      if (modAction) {
        e.preventDefault();
        if (!e.repeat) {
          this.engageModifier(modAction);
        }
        return;
      }

      // 16 String keys
      const strIdx = keymap.stringKeys[e.code];
      if (strIdx !== undefined) {
        e.preventDefault();
        if (!e.repeat) {
          this.pressedStringKeys.add(e.code);
          this.pluckString(strIdx);
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      const keymap = this.getCurrentKeymap();

      const modAction = keymap.modifierKeys[e.code];
      if (modAction) {
        this.releaseModifier(modAction);
      }

      if (this.pressedStringKeys.has(e.code)) {
        this.pressedStringKeys.delete(e.code);
        const keycap = this.keycapByCode.get(e.code);
        keycap?.classList.remove('active', 'stopped-pluck');
      }
    });

    window.addEventListener('blur', () => {
      this.activeModifiers.clear();
      this.pressedStringKeys.clear();
      this.audio.setLiveBend(0);
      this.audio.setLiveVibrato(false);
      this.scene.setGlobalBend(false);
      this.scene.setGlobalVibrato(false);
      this.refreshKeycapPitchPreviews();
      this.syncModifierVisuals();
      this.keycapByCode.forEach((el) => el.classList.remove('active', 'stopped-pluck'));
    });
  }

  private playDemoPhrase(): void {
    this.stopDemo();
    const unlockPromise = this.audio.unlockFromGesture();
    this.dismissAudioBanner();

    const song = DEMO_SONGS[this.selectedDemoId];
    if (this.modeId !== song.modeId) {
      this.switchMode(song.modeId);
    }

    this.isDemoPlaying = true;
    this.demoBtn.innerHTML = '■ <span class="mm-sans">ရပ်ရန်</span>';
    this.demoBtn.classList.add('playing');
    this.demoCaptionText.textContent = `${song.titleMm} · ${song.composerMm}`;
    this.demoCaptionEl.classList.remove('hidden');

    const scheduleAll = () => {
      if (!this.isDemoPlaying) return;
      let accMs = 0;
      for (const step of song.steps) {
        accMs += step.delayMs;
        const t = window.setTimeout(() => {
          if (step.caption) {
            this.demoCaptionText.textContent = step.caption;
          }
          // Optional open bass thumb resonance (never affected by melody's Ateik stop)
          if (step.bassString !== undefined) {
            this.pluckString(step.bassString, {
              stopSemitones: 0,
              velocity: 0.56,
            });
          }
          for (const strIdx of step.strings) {
            this.pluckString(strIdx, {
              stopSemitones: step.stopSemitones ?? 0,
              bend: step.bend ?? false,
              vibrato: step.vibrato ?? false,
              velocity: step.velocity ?? 0.85,
            });
          }
        }, accMs);
        this.demoTimers.push(t);
      }

      const endTimer = window.setTimeout(() => {
        this.stopDemo();
      }, accMs + 1800);
      this.demoTimers.push(endTimer);
    };

    if (this.audio.isRunning()) {
      scheduleAll();
    } else {
      void unlockPromise.then(() => scheduleAll());
    }
  }

  private stopDemo(damp = false): void {
    for (const t of this.demoTimers) {
      window.clearTimeout(t);
    }
    this.demoTimers = [];
    this.isDemoPlaying = false;
    this.demoBtn.innerHTML = '▶ <span class="mm-sans">ဖွင့်ရန်</span>';
    this.demoBtn.classList.remove('playing');
    this.demoCaptionEl.classList.add('hidden');
    if (damp) {
      this.audio.dampAll();
      this.scene.dampAll();
      this.syncModifierVisuals();
    }
  }

  private startMeterLoop(): void {
    const tick = () => {
      const energies = this.audio.getStringEnergies();
      let ringingCount = 0;

      for (let i = 0; i < 16; i++) {
        const e = energies[i];
        const col = this.stringBarCols[i];
        const fill = this.stringBarFills[i];
        if (!col || !fill) continue;

        const pct = Math.max(10, Math.round(e * 100));
        fill.style.height = `${pct}%`;

        const isRinging = e > 0.03;
        if (isRinging) ringingCount++;
        const isStopped = this.stringStoppedState[i];

        col.classList.toggle('ringing', isRinging && !isStopped);
        col.classList.toggle('stopped-ringing', isRinging && isStopped);
      }

      this.hudActiveCount.textContent = `${ringingCount} ringing`;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

new SaungApp();
