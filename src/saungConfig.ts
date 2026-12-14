export type SaungModeId = 'hnyin-lon' | 'auk-pyan' | 'pale' | 'myin-zaing';
export type IntonationId = 'burmese' | 'western';
export type KeymapId = 'two-hand' | 'linear';
export type StringRegister = 'bass' | 'mid' | 'high';

export interface SaungStringSpec {
  /** 0 = lowest/longest (String 16), 15 = highest/shortest (String 1) */
  index: number;
  /** Traditional Burmese string number (1 = highest, 16 = lowest) */
  stringNumber: number;
  /** Western note label, e.g. C4 */
  note: string;
  /** Pitch class without octave, e.g. C, Bb */
  pitchClass: string;
  octave: number;
  /** Base 12-TET MIDI note number */
  midi: number;
  /** Burmese traditional pitch offset in cents from 12-TET */
  burmeseCentOffset: number;
  /** Burmese traditional degree label */
  burmeseName: string;
  burmeseScript: string;
  register: StringRegister;
  isTonic: boolean;
  rightHandFinger: 'Thumb' | 'Index';
}

export interface SaungModeDefinition {
  id: SaungModeId;
  name: string;
  burmeseScript: string;
  tonicLabel: string;
  subtitle: string;
  description: string;
  strings: SaungStringSpec[];
}

export type LeftHandAction =
  | 'stop1'
  | 'stop2'
  | 'bend'
  | 'vibrato'
  | 'damp'
  | 'sweepUp'
  | 'sweepDown';

export interface KeyBindingInfo {
  code: string;
  label: string;
  kind: 'string' | 'modifier';
  stringIndex?: number;
  action?: LeftHandAction;
  actionTitle?: string;
  actionSub?: string;
}

const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

const BURMESE_PITCH_META: Record<
  string,
  { name: string; script: string; burmeseCentOffset: number }
> = {
  C: { name: 'Than Hman', script: 'သံမှန်', burmeseCentOffset: 0 },
  D: { name: 'Hkun Hnathan', script: 'ခုနစ်သံ', burmeseCentOffset: -6 },
  Eb: { name: 'Chauk Pauk (Low)', script: 'ခြောက်ပေါက်', burmeseCentOffset: 10 },
  E: { name: 'Chauk Pauk', script: 'ခြောက်ပေါက်', burmeseCentOffset: -32 },
  F: { name: 'Nga Bauk', script: 'ငါးပေါက်', burmeseCentOffset: 14 },
  'F#': { name: 'Nga Bauk (High)', script: 'ငါးပေါက်', burmeseCentOffset: 0 },
  G: { name: 'Lei Bauk', script: 'လေးပေါက်', burmeseCentOffset: 2 },
  Ab: { name: 'Thoun Bauk (Low)', script: 'သုံးပေါက်', burmeseCentOffset: 8 },
  A: { name: 'Thoun Bauk', script: 'သုံးပေါက်', burmeseCentOffset: -14 },
  Bb: { name: 'Hna Bauk', script: 'နှစ်ပေါက်', burmeseCentOffset: 12 },
  B: { name: 'Hna Bauk (Neutral)', script: 'နှစ်ပေါက်', burmeseCentOffset: -32 },
  'C#': { name: 'Than Hman (High)', script: 'သံမှန်', burmeseCentOffset: 0 },
};

function parseNoteToMidi(note: string): { pitchClass: string; octave: number; midi: number } {
  const match = /^([A-G](?:b|#)?)(\d)$/.exec(note);
  if (!match) {
    throw new Error(`Invalid note: ${note}`);
  }
  const pitchClass = match[1];
  const octave = Number(match[2]);
  const semitoneMap: Record<string, number> = {
    C: 0,
    'C#': 1,
    Db: 1,
    D: 2,
    'D#': 3,
    Eb: 3,
    E: 4,
    F: 5,
    'F#': 6,
    Gb: 6,
    G: 7,
    'G#': 8,
    Ab: 8,
    A: 9,
    'A#': 10,
    Bb: 10,
    B: 11,
  };
  const midi = (octave + 1) * 12 + semitoneMap[pitchClass];
  return { pitchClass, octave, midi };
}

function build16Strings(notesLowToHigh: string[], tonicPitchClass: string): SaungStringSpec[] {
  return notesLowToHigh.map((note, index) => {
    const stringNumber = 16 - index;
    const { pitchClass, octave, midi } = parseNoteToMidi(note);
    const meta = BURMESE_PITCH_META[pitchClass] ?? {
      name: pitchClass,
      script: '',
      burmeseCentOffset: 0,
    };
    const register: StringRegister = index < 5 ? 'bass' : index < 10 ? 'mid' : 'high';
    const rightHandFinger: 'Thumb' | 'Index' = index < 7 ? 'Thumb' : 'Index';
    return {
      index,
      stringNumber,
      note,
      pitchClass,
      octave,
      midi,
      burmeseCentOffset: meta.burmeseCentOffset,
      burmeseName: meta.name,
      burmeseScript: meta.script,
      register,
      isTonic: pitchClass === tonicPitchClass,
      rightHandFinger,
    };
  });
}

export const SAUNG_MODES: Record<SaungModeId, SaungModeDefinition> = {
  'hnyin-lon': {
    id: 'hnyin-lon',
    name: 'Hnyin-lon',
    burmeseScript: 'ညှင်းလုံး',
    tonicLabel: 'Tonic C · Than Hman',
    subtitle: 'Primary Classical Mode (C – D – E – G – A)',
    description:
      'Foundational Burmese court mode for Kyo & Bwe suites. Open strings form 5-tone octaves; left-hand stopping supplies F (+1 on E) and B (+2 on A).',
    strings: build16Strings(
      [
        'G2', 'A2', 'C3', 'D3', 'E3',
        'G3', 'A3', 'C4', 'D4', 'E4',
        'G4', 'A4', 'C5', 'D5', 'E5', 'G5',
      ],
      'C'
    ),
  },
  'auk-pyan': {
    id: 'auk-pyan',
    name: 'Auk-pyan',
    burmeseScript: 'အောက်ပြန်',
    tonicLabel: 'Tonic F · Nga Bauk',
    subtitle: 'Subdominant Mode (F – G – A – C – D)',
    description:
      'Retunes the E strings up to F and extends the bass to F2, shifting the modal anchor to Nga Bauk (F) for lyrical Pat-pyo melodies.',
    strings: build16Strings(
      [
        'F2', 'G2', 'A2', 'C3', 'D3',
        'F3', 'G3', 'A3', 'C4', 'D4',
        'F4', 'G4', 'A4', 'C5', 'D5', 'F5',
      ],
      'F'
    ),
  },
  pale: {
    id: 'pale',
    name: 'Pale',
    burmeseScript: 'ပုလဲ',
    tonicLabel: 'Tonic B♭ · Hna Bauk',
    subtitle: 'Expressive Mode (F – G – B♭ – C – D)',
    description:
      'Retunes A strings to B♭, lending a gentle, floating atmosphere prized in classical Yodaya and romantic vocal accompaniment.',
    strings: build16Strings(
      [
        'F2', 'G2', 'Bb2', 'C3', 'D3',
        'F3', 'G3', 'Bb3', 'C4', 'D4',
        'F4', 'G4', 'Bb4', 'C5', 'D5', 'F5',
      ],
      'Bb'
    ),
  },
  'myin-zaing': {
    id: 'myin-zaing',
    name: 'Myin-zaing',
    burmeseScript: 'မြင်စိုင်း',
    tonicLabel: 'Tonic E · Chauk Pauk',
    subtitle: 'Ancient Royal Mode (G – A – B – D – E)',
    description:
      'Retunes C strings down to B, creating a luminous pentatonic architecture anchored on E/G for stately traditional pieces.',
    strings: build16Strings(
      [
        'G2', 'A2', 'B2', 'D3', 'E3',
        'G3', 'A3', 'B3', 'D4', 'E4',
        'G4', 'A4', 'B4', 'D5', 'E5', 'G5',
      ],
      'E'
    ),
  },
};

export function toBurmeseDigits(value: number | string): string {
  const digits = ['၀', '၁', '၂', '၃', '၄', '၅', '၆', '၇', '၈', '၉'];
  return String(value).replace(/\d/g, (d) => digits[Number(d)]);
}

export function getBurmesePitchInfo(noteLabel: string): { name: string; script: string } {
  const pc = noteLabel.replace(/\d+$/, '');
  const meta = BURMESE_PITCH_META[pc];
  return meta ? { name: meta.name, script: meta.script } : { name: pc, script: '' };
}

export function midiToFrequency(midi: number, centOffset = 0): number {
  return 440 * Math.pow(2, (midi - 69 + centOffset / 100) / 12);
}

export function formatMidiNote(midi: number): string {
  const rounded = Math.round(midi);
  const pc = NOTE_NAMES_SHARP[((rounded % 12) + 12) % 12];
  const octave = Math.floor(rounded / 12) - 1;
  return `${pc}${octave}`;
}

export function computeEffectivePitch(
  spec: SaungStringSpec,
  intonation: IntonationId,
  stopSemitones: number,
  bendCents: number
): {
  frequency: number;
  noteLabel: string;
  centsFrom12Tet: number;
  isStopped: boolean;
} {
  const effectiveMidi = spec.midi + stopSemitones;
  const noteLabel = formatMidiNote(effectiveMidi);
  const effectivePc = noteLabel.replace(/\d+$/, '');
  const baseBurmeseOffset =
    intonation === 'burmese'
      ? (BURMESE_PITCH_META[effectivePc]?.burmeseCentOffset ?? spec.burmeseCentOffset)
      : 0;
  const totalCents = baseBurmeseOffset + bendCents;
  const frequency = midiToFrequency(effectiveMidi, totalCents);
  return {
    frequency,
    noteLabel,
    centsFrom12Tet: Math.round(totalCents),
    isStopped: stopSemitones > 0,
  };
}

/**
 * Physical keyboard bindings keyed by KeyboardEvent.code (layout-independent,
 * inspired by tylerwhughes.com/accordion).
 */
export interface KeymapDefinition {
  id: KeymapId;
  name: string;
  tipHtml: string;
  /** Map from KeyboardEvent.code to stringIndex (0..15) */
  stringKeys: Record<string, number>;
  /** Reverse map from stringIndex (0..15) to primary display label */
  stringLabels: string[];
  /** Map from KeyboardEvent.code to LeftHandAction */
  modifierKeys: Record<string, LeftHandAction>;
  /** Visual rows for the on-screen interactive keyboard deck */
  visualLayout: {
    leftHand: Array<{
      code: string;
      label: string;
      action: LeftHandAction;
      title: string;
      sub: string;
      wide?: boolean;
    }>;
    rightRows: Array<{
      rowTitle: string;
      register: StringRegister;
      keys: Array<{ code: string; label: string; stringIndex: number }>;
    }>;
  };
}

export const KEYMAPS: Record<KeymapId, KeymapDefinition> = {
  'two-hand': {
    id: 'two-hand',
    name: 'Two-Hand Saung',
    tipHtml:
      '<strong>Right Hand</strong> plucks 3 vertical octaves (<code>U–]</code> high · <code>J–\'</code> mid · <code>M–R⇧</code> bass). Hold <strong>Left Hand</strong> <code>A</code> (+1) or <code>S</code> (+2) to stop strings, <code>D</code> to pitch-bend, <code>F</code> for vibrato, <code>Space</code> to dampen.',
    stringKeys: {
      // Bass Octave (Strings 16 -> 12)
      KeyM: 0,
      Comma: 1,
      Period: 2,
      Slash: 3,
      ShiftRight: 4,
      // Middle Octave (Strings 11 -> 7)
      KeyJ: 5,
      KeyK: 6,
      KeyL: 7,
      Semicolon: 8,
      Quote: 9,
      // Treble Octave (Strings 6 -> 1)
      KeyU: 10,
      KeyI: 11,
      KeyO: 12,
      KeyP: 13,
      BracketLeft: 14,
      BracketRight: 15,
    },
    stringLabels: ['M', ',', '.', '/', 'R⇧', 'J', 'K', 'L', ';', "'", 'U', 'I', 'O', 'P', '[', ']'],
    modifierKeys: {
      KeyA: 'stop1',
      ShiftLeft: 'stop1',
      KeyS: 'stop2',
      KeyD: 'bend',
      KeyF: 'vibrato',
      Space: 'damp',
      KeyW: 'sweepUp',
      KeyE: 'sweepDown',
    },
    visualLayout: {
      leftHand: [
        { code: 'KeyW', label: 'W', action: 'sweepUp', title: 'အတက်ခတ်', sub: 'Sweep ↑' },
        { code: 'KeyE', label: 'E', action: 'sweepDown', title: 'အဆင်းခတ်', sub: 'Sweep ↓' },
        { code: 'KeyA', label: 'A', action: 'stop1', title: 'အတိတ် +၁', sub: 'Stop +1' },
        { code: 'KeyS', label: 'S', action: 'stop2', title: 'အတိတ် +၂', sub: 'Stop +2' },
        { code: 'KeyD', label: 'D', action: 'bend', title: 'အသံဆွဲ', sub: 'Pitch Bend' },
        { code: 'KeyF', label: 'F', action: 'vibrato', title: 'တုန်ခါသံ', sub: 'Vibrato' },
        { code: 'Space', label: 'SPACE', action: 'damp', title: 'အသံပိတ် · Dampen', sub: 'ဘယ်လက်ဝါး', wide: true },
      ],
      rightRows: [
        {
          rowTitle: 'အထက် · ၆–၁',
          register: 'high',
          keys: [
            { code: 'KeyU', label: 'U', stringIndex: 10 },
            { code: 'KeyI', label: 'I', stringIndex: 11 },
            { code: 'KeyO', label: 'O', stringIndex: 12 },
            { code: 'KeyP', label: 'P', stringIndex: 13 },
            { code: 'BracketLeft', label: '[', stringIndex: 14 },
            { code: 'BracketRight', label: ']', stringIndex: 15 },
          ],
        },
        {
          rowTitle: 'အလယ် · ၁၁–၇',
          register: 'mid',
          keys: [
            { code: 'KeyJ', label: 'J', stringIndex: 5 },
            { code: 'KeyK', label: 'K', stringIndex: 6 },
            { code: 'KeyL', label: 'L', stringIndex: 7 },
            { code: 'Semicolon', label: ';', stringIndex: 8 },
            { code: 'Quote', label: "'", stringIndex: 9 },
          ],
        },
        {
          rowTitle: 'အောက် · ၁၆–၁၂',
          register: 'bass',
          keys: [
            { code: 'KeyM', label: 'M', stringIndex: 0 },
            { code: 'Comma', label: ',', stringIndex: 1 },
            { code: 'Period', label: '.', stringIndex: 2 },
            { code: 'Slash', label: '/', stringIndex: 3 },
            { code: 'ShiftRight', label: 'R⇧', stringIndex: 4 },
          ],
        },
      ],
    },
  },
  linear: {
    id: 'linear',
    name: 'Linear 1–16',
    tipHtml:
      '<strong>Linear Sweep:</strong> Bottom row <code>Z–,</code> plays Strings 16–9 (Bass/Mid), Home row <code>A–K</code> plays Strings 8–1 (Mid/Treble). Hold <code>Shift</code> (+1), <code>Space</code> (+2), <code>Q</code> (Bend), <code>W</code> (Vibrato), <code>E</code> (Dampen).',
    stringKeys: {
      KeyZ: 0,
      KeyX: 1,
      KeyC: 2,
      KeyV: 3,
      KeyB: 4,
      KeyN: 5,
      KeyM: 6,
      Comma: 7,
      KeyA: 8,
      KeyS: 9,
      KeyD: 10,
      KeyF: 11,
      KeyG: 12,
      KeyH: 13,
      KeyJ: 14,
      KeyK: 15,
    },
    stringLabels: ['Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K'],
    modifierKeys: {
      ShiftLeft: 'stop1',
      ShiftRight: 'stop1',
      Space: 'stop2',
      KeyQ: 'bend',
      KeyW: 'vibrato',
      KeyE: 'damp',
      KeyR: 'sweepUp',
      KeyT: 'sweepDown',
    },
    visualLayout: {
      leftHand: [
        { code: 'KeyR', label: 'R', action: 'sweepUp', title: 'အတက်ခတ်', sub: 'Sweep ↑' },
        { code: 'KeyT', label: 'T', action: 'sweepDown', title: 'အဆင်းခတ်', sub: 'Sweep ↓' },
        { code: 'ShiftLeft', label: 'SHIFT', action: 'stop1', title: 'အတိတ် +၁', sub: 'Stop +1' },
        { code: 'Space', label: 'SPACE', action: 'stop2', title: 'အတိတ် +၂', sub: 'Stop +2' },
        { code: 'KeyQ', label: 'Q', action: 'bend', title: 'အသံဆွဲ', sub: 'Pitch Bend' },
        { code: 'KeyW', label: 'W', action: 'vibrato', title: 'တုန်ခါသံ', sub: 'Vibrato' },
        { code: 'KeyE', label: 'E', action: 'damp', title: 'အသံပိတ် · Dampen', sub: 'Mute All', wide: true },
      ],
      rightRows: [
        {
          rowTitle: 'အထက် · ၈–၁',
          register: 'high',
          keys: [
            { code: 'KeyA', label: 'A', stringIndex: 8 },
            { code: 'KeyS', label: 'S', stringIndex: 9 },
            { code: 'KeyD', label: 'D', stringIndex: 10 },
            { code: 'KeyF', label: 'F', stringIndex: 11 },
            { code: 'KeyG', label: 'G', stringIndex: 12 },
            { code: 'KeyH', label: 'H', stringIndex: 13 },
            { code: 'KeyJ', label: 'J', stringIndex: 14 },
            { code: 'KeyK', label: 'K', stringIndex: 15 },
          ],
        },
        {
          rowTitle: 'အောက် · ၁၆–၉',
          register: 'bass',
          keys: [
            { code: 'KeyZ', label: 'Z', stringIndex: 0 },
            { code: 'KeyX', label: 'X', stringIndex: 1 },
            { code: 'KeyC', label: 'C', stringIndex: 2 },
            { code: 'KeyV', label: 'V', stringIndex: 3 },
            { code: 'KeyB', label: 'B', stringIndex: 4 },
            { code: 'KeyN', label: 'N', stringIndex: 5 },
            { code: 'KeyM', label: 'M', stringIndex: 6 },
            { code: 'Comma', label: ',', stringIndex: 7 },
          ],
        },
      ],
    },
  },
};

export type DemoSongId = 'myanma-seik-yin' | 'kyo-phrase';

export interface DemoStep {
  delayMs: number;
  strings: number[];
  /** Optional open bass thumb string plucked simultaneously (never affected by melody Ateik stop) */
  bassString?: number;
  stopSemitones?: number;
  bend?: boolean;
  vibrato?: boolean;
  damp?: boolean;
  velocity?: number;
  /** Optional Burmese lyric / section caption shown live while the saung plays */
  caption?: string;
}

export interface DemoSongDefinition {
  id: DemoSongId;
  titleMm: string;
  titleEn: string;
  composerMm: string;
  modeId: SaungModeId;
  steps: DemoStep[];
}

/**
 * Maps Jianpu numbered notation tokens (C = 1, in Hnyin-lon mode) to exact 16-string
 * saung stringIndex + Left-Hand Ateik stop (+1 / +2).
 *
 * Suffix conventions:
 *  `_` = octave below (5_ = G3, 6_ = A3, 7_ = B3)
 *  `^` = octave above (1^ = C5, 2^ = D5, 3^ = E5, 6^ = A5)
 *  `#` = sharp accidental (#4 = F#4)
 */
const JIANPU_TO_HNYIN_LON: Record<string, { str: number; stop: number; bass?: number }> = {
  '5_': { str: 5, stop: 0, bass: 0 }, // G3 (bass G2)
  '6_': { str: 6, stop: 0, bass: 1 }, // A3 (bass A2)
  '7_': { str: 6, stop: 2, bass: 0 }, // B3 (A3 +2, bass G2)
  '1': { str: 7, stop: 0, bass: 2 }, // C4 (bass C3)
  '2': { str: 8, stop: 0, bass: 3 }, // D4 (bass D3)
  '3': { str: 9, stop: 0, bass: 2 }, // E4 (bass C3)
  '4': { str: 9, stop: 1, bass: 1 }, // F4 (E4 +1)
  '#4': { str: 9, stop: 2, bass: 3 }, // F#4 (E4 +2, bass D3)
  '5': { str: 10, stop: 0, bass: 0 }, // G4 (bass G2)
  '6': { str: 11, stop: 0, bass: 1 }, // A4 (bass A2)
  '7': { str: 11, stop: 2, bass: 0 }, // B4 (A4 +2, bass G2)
  '1^': { str: 12, stop: 0, bass: 2 }, // C5 (bass C3)
  '2^': { str: 13, stop: 0, bass: 3 }, // D5 (bass D3)
  '3^': { str: 14, stop: 0, bass: 4 }, // E5 (bass E3)
  '5^': { str: 15, stop: 0, bass: 5 }, // G5 (bass G3)
  '6^': { str: 15, stop: 2, bass: 1 }, // A5 (G5 +2, bass A2)
};

type JianpuEvent = [token: string, beats: number, opts?: { caption?: string; bass?: boolean; vibrato?: boolean }];

function compileJianpuScore(events: JianpuEvent[], bpm: number): DemoStep[] {
  const msPerBeat = 60000 / bpm;
  const steps: DemoStep[] = [];
  let pendingDelayMs = 0;
  let pendingCaption: string | undefined;

  for (const [token, beats, opts] of events) {
    if (opts?.caption) {
      pendingCaption = opts.caption;
    }

    if (token === '-' || token === '0') {
      pendingDelayMs += Math.round(beats * msPerBeat);
      continue;
    }

    const mapped = JIANPU_TO_HNYIN_LON[token];
    if (!mapped) {
      pendingDelayMs += Math.round(beats * msPerBeat);
      continue;
    }

    steps.push({
      delayMs: pendingDelayMs,
      strings: [mapped.str],
      bassString: opts?.bass ? mapped.bass : undefined,
      stopSemitones: mapped.stop,
      vibrato: opts?.vibrato,
      velocity: beats >= 1 ? 0.88 : 0.78,
      caption: pendingCaption,
    });
    pendingCaption = undefined;
    pendingDelayMs = Math.round(beats * msPerBeat);
  }

  return steps;
}

/**
 * Exact bar-by-bar Jianpu transcription from the Myanmar cipher score of
 * "မြန်မာ့ရှုခင်း မြန်မာ့စိတ်ရင်း" (Intro အတော + [A] + [B] + [C]).
 */
const MYANMA_SEIK_YIN_JIANPU: JianpuEvent[] = [
  // ==================== INTRO (အတော) ====================
  // Bar 1: - 1^7_ 67_ 1^
  ['-', 0.15, { caption: 'အတော (Intro) · မြန်မာ့ရှုခင်း မြန်မာ့စိတ်ရင်း' }],
  ['1^', 0.5, { bass: true }], ['7', 0.5], ['6', 0.5], ['7', 0.5], ['1^', 1, { bass: true }],
  // Bar 2: 1^2^_ 6^2^_ 1^7_ 65_
  ['1^', 0.5, { bass: true }], ['2^', 0.5], ['6^', 0.5], ['2^', 0.5], ['1^', 0.5], ['7', 0.5], ['6', 0.5], ['5', 0.5],
  // Bar 3: 01^_ 1^7_ 76_ 65_
  ['0', 0.5], ['1^', 0.5, { bass: true }], ['1^', 0.5], ['7', 0.5], ['7', 0.5], ['6', 0.5], ['6', 0.5], ['5', 0.5],
  // Bar 4: 54_ 43_ 32_ 21_
  ['5', 0.5, { bass: true }], ['4', 0.5], ['4', 0.5], ['3', 0.5], ['3', 0.5], ['2', 0.5], ['2', 0.5], ['1', 0.5, { bass: true }],

  // ==================== SECTION [A] ====================
  // Bar 1: - 3 6 5
  ['-', 1, { caption: '[A] တစ်ရောင်တည်းမခြယ် အရောင်ဝဲလည် တောနဲ့တောင်စွယ်…' }],
  ['3', 1, { bass: true }], ['6', 1], ['5', 1],
  // Bar 2: - 3 6 5
  ['-', 1], ['3', 1, { bass: true }], ['6', 1], ['5', 1],
  // Bar 3: - 76_ 35_ 35_
  ['-', 1], ['7', 0.5], ['6', 0.5], ['3', 0.5, { bass: true }], ['5', 0.5], ['3', 0.5], ['5', 0.5],
  // Bar 4: - 55_ 67_ 65_
  ['-', 1], ['5', 0.5, { bass: true }], ['5', 0.5], ['6', 0.5], ['7', 0.5], ['6', 0.5], ['5', 0.5],
  // Bar 5: - 1^3^_ 76_ 75_
  ['-', 1], ['1^', 0.5, { bass: true }], ['3^', 0.5], ['7', 0.5], ['6', 0.5], ['7', 0.5], ['5', 0.5],
  // Bar 6: - 3 6 6
  ['-', 1], ['3', 1, { bass: true }], ['6', 1], ['6', 1],
  // Bar 7: - 76_ 56_ 76_
  ['-', 1], ['7', 0.5], ['6', 0.5], ['5', 0.5], ['6', 0.5], ['7', 0.5], ['6', 0.5],

  // Line 2 of [A]: လယ်ယာတလင်း ရှုခင်းတွေက စုံလင်ပေတယ်…
  // Bar 8: - 65_ #45_ 65_
  ['-', 1, { caption: '[A] လယ်ယာတလင်း ရှုခင်းတွေက စုံလင်ပေတယ်…' }],
  ['6', 0.5], ['5', 0.5], ['#4', 0.5], ['5', 0.5], ['6', 0.5], ['5', 0.5, { bass: true }],
  // Bar 9: - 7 5 4
  ['-', 1], ['7', 1], ['5', 1, { bass: true }], ['4', 1],
  // Bar 10: 43_ 27__ 1 5
  ['4', 0.5], ['3', 0.5], ['2', 0.5], ['7_', 0.5], ['1', 1, { bass: true }], ['5', 1],
  // Bar 11: 33_ 34_ 52_ 32_
  ['3', 0.5, { bass: true }], ['3', 0.5], ['3', 0.5], ['4', 0.5], ['5', 0.5], ['2', 0.5], ['3', 0.5], ['2', 0.5],
  // Bar 12: 65_ 67_ 65_ 32_
  ['6', 0.5], ['5', 0.5], ['6', 0.5], ['7', 0.5], ['6', 0.5], ['5', 0.5], ['3', 0.5], ['2', 0.5],
  // Bar 13: 1 - - - (အတော rest)
  ['1', 4, { bass: true, vibrato: true }],

  // ==================== SECTION [B] ====================
  // Bar 1: - 4 4 53_
  ['-', 1, { caption: '[B] စေတီပုထိုး ဂူအမျိုးမျိုး တို့ဘိုးဘွား တည်ထားပါတယ်…' }],
  ['4', 1, { bass: true }], ['4', 1], ['5', 0.5], ['3', 0.5],
  // Bar 2: - 45_ 75_ 43_
  ['-', 1], ['4', 0.5], ['5', 0.5], ['7', 0.5], ['5', 0.5], ['4', 0.5], ['3', 0.5],
  // Bar 3: - 3 4 27__
  ['-', 1], ['3', 1, { bass: true }], ['4', 1], ['2', 0.5], ['7_', 0.5],
  // Bar 4: 1 27__ 1 6
  ['1', 1, { bass: true }], ['2', 0.5], ['7_', 0.5], ['1', 1], ['6', 1],
  // Bar 5: 53_ 21_ 23_ 27__
  ['5', 0.5, { bass: true }], ['3', 0.5], ['2', 0.5], ['1', 0.5], ['2', 0.5], ['3', 0.5], ['2', 0.5], ['7_', 0.5],
  // Bar 6: 17__ 6_2_ 17__ 6_5__
  ['1', 0.5, { bass: true }], ['7_', 0.5], ['6_', 0.5], ['2', 0.5], ['1', 0.5], ['7_', 0.5], ['6_', 0.5], ['5_', 0.5],

  // Line 2 of [B]: ရွှေအိုရွှေမှေး ရွှေကိုယ်လေး…
  // Bar 7: 12_ 32_ 5 2
  ['1', 0.5, { bass: true, caption: '[B] ရွှေအိုရွှေမှေး ရွှေကိုယ်လေး ဝင်းဝါလို့ထယ်…' }],
  ['2', 0.5], ['3', 0.5], ['2', 0.5], ['5', 1], ['2', 1],
  // Bar 8: 7 6 5 -
  ['7', 1], ['6', 1], ['5', 2, { bass: true }],
  // Bar 9: - 24_ 7 1^2^_
  ['-', 1], ['2', 0.5], ['4', 0.5], ['7', 1], ['1^', 0.5, { bass: true }], ['2^', 0.5],
  // Bar 10: 3^2^_ 2^1^_ 1^7_ 65_
  ['3^', 0.5, { bass: true }], ['2^', 0.5], ['2^', 0.5], ['1^', 0.5], ['1^', 0.5], ['7', 0.5], ['6', 0.5], ['5', 0.5],
  // Bar 11: - 76_ 71^_ 2^1^_
  ['-', 1], ['7', 0.5], ['6', 0.5], ['7', 0.5], ['1^', 0.5], ['2^', 0.5], ['1^', 0.5],
  // Bar 12: 5 - - -
  ['5', 4, { bass: true, vibrato: true }],
  // Bar 13: - 1^ 7 6
  ['-', 1], ['1^', 1, { bass: true }], ['7', 1], ['6', 1],

  // Line 3 of [B]: တန်ဆောင်းပြသာဒ် ကျောင်းဇရပ်တွေနဲ့…
  // Bar 14: 65_ #43_ 45_ 43_
  ['6', 0.5, { caption: '[B] တန်ဆောင်းပြသာဒ် ကျောင်းဇရပ်တွေနဲ့ ရွှင်ကြည်မနောဝယ်…' }],
  ['5', 0.5], ['#4', 0.5], ['3', 0.5], ['4', 0.5], ['5', 0.5], ['4', 0.5], ['3', 0.5],
  // Bar 15: - 76_ 3 5
  ['-', 1], ['7', 0.5], ['6', 0.5], ['3', 1, { bass: true }], ['5', 1],
  // Bar 16: 3 5 67_ 65_
  ['3', 1], ['5', 1], ['6', 0.5], ['7', 0.5], ['6', 0.5], ['5', 0.5],
  // Bar 17: 1 1 1 7_5__
  ['1', 1, { bass: true }], ['1', 1], ['1', 1], ['7_', 0.5], ['5_', 0.5],
  // Bar 18: 6_ 7_5__ 6_ -
  ['6_', 1, { bass: true }], ['7_', 0.5], ['5_', 0.5], ['6_', 2],
  // Bar 19: - 76_ 3 5
  ['-', 1], ['7', 0.5], ['6', 0.5], ['3', 1, { bass: true }], ['5', 1],
  // Bar 20: - 76_ 3 5
  ['-', 1], ['7', 0.5], ['6', 0.5], ['3', 1, { bass: true }], ['5', 1],

  // Line 4 of [B]
  // Bar 21: #45_ 45_ 63_ 43_
  ['#4', 0.5], ['5', 0.5], ['4', 0.5], ['5', 0.5], ['6', 0.5], ['3', 0.5], ['4', 0.5], ['3', 0.5],
  // Bar 22: 65_ 67_ 65_ 32_
  ['6', 0.5], ['5', 0.5], ['6', 0.5], ['7', 0.5], ['6', 0.5], ['5', 0.5], ['3', 0.5], ['2', 0.5],
  // Bar 23: 1 54_ 34_ 34_
  ['1', 1, { bass: true }], ['5', 0.5], ['4', 0.5], ['3', 0.5], ['4', 0.5], ['3', 0.5], ['4', 0.5],
  // Bar 24: 56_ 54_ 34_ 32_
  ['5', 0.5, { bass: true }], ['6', 0.5], ['5', 0.5], ['4', 0.5], ['3', 0.5], ['4', 0.5], ['3', 0.5], ['2', 0.5],

  // ==================== SECTION [C] ====================
  // Bar 1: - 6 6 75_
  ['-', 1, { caption: '[C] မြန်မာတို့မြေနယ် သဒ္ဓါမချို့လေတယ်…' }],
  ['6', 1, { bass: true }], ['6', 1], ['7', 0.5], ['5', 0.5],
  // Bar 2: 07_ 63_ #45_ 6
  ['0', 0.5], ['7', 0.5], ['6', 0.5], ['3', 0.5], ['#4', 0.5], ['5', 0.5], ['6', 1, { bass: true }],
  // Bar 3: - 5 5 6#4_
  ['-', 1], ['5', 1, { bass: true }], ['5', 1], ['6', 0.5], ['#4', 0.5],
  // Bar 4: 06_ 52_ 3#4_ 5
  ['0', 0.5], ['6', 0.5], ['5', 0.5], ['2', 0.5], ['3', 0.5], ['#4', 0.5], ['5', 1, { bass: true }],
  // Bar 5: - 4 53_ 4
  ['-', 1], ['4', 1], ['5', 0.5], ['3', 0.5], ['4', 1],
  // Bar 6: 3 42_ 3 -
  ['3', 1, { bass: true }], ['4', 0.5], ['2', 0.5], ['3', 2],
  // Bar 7: - 5 73_ 45_
  ['-', 1], ['5', 1, { bass: true }], ['7', 0.5], ['3', 0.5], ['4', 0.5], ['5', 0.5],
  // Bar 8: 45_ 43_ 23_ 21_
  ['4', 0.5], ['5', 0.5], ['4', 0.5], ['3', 0.5], ['2', 0.5], ['3', 0.5], ['2', 0.5], ['1', 0.5, { bass: true }],

  // Line 2 of [C]: လာလော့ဧည့်သည် ရှုလော့ဧည့်သည်…
  // Bar 9: - - 5#4_ 31_
  ['-', 2, { caption: '[C] လာလော့ဧည့်သည် ရှုလော့ဧည့်သည်…' }],
  ['5', 0.5], ['#4', 0.5], ['3', 0.5], ['1', 0.5],
  // Bar 10: 32_ 2#4_ 33_ 65_
  ['3', 0.5], ['2', 0.5], ['2', 0.5], ['#4', 0.5], ['3', 0.5], ['3', 0.5], ['6', 0.5], ['5', 0.5],
  // Bar 11: 5 6 71^_ 76_
  ['5', 1, { bass: true }], ['6', 1], ['7', 0.5], ['1^', 0.5], ['7', 0.5], ['6', 0.5],
  // Bar 12: - 3 #45_ 43_
  ['-', 1], ['3', 1], ['#4', 0.5], ['5', 0.5], ['4', 0.5], ['3', 0.5],
  // Bar 13: - 5 65_ #42_
  ['-', 1], ['5', 1, { bass: true }], ['6', 0.5], ['5', 0.5], ['#4', 0.5], ['2', 0.5],
  // Bar 14: #4 3 7 6
  ['#4', 1], ['3', 1], ['7', 1], ['6', 1, { bass: true }],
  // Bar 15: 1^ 75_ 7 6
  ['1^', 1, { bass: true }], ['7', 0.5], ['5', 0.5], ['7', 1], ['6', 1],
  // Bar 16: 65_ 42_ #4 3
  ['6', 0.5], ['5', 0.5], ['4', 0.5], ['2', 0.5], ['#4', 1], ['3', 1, { bass: true }],

  // Line 3 of [C]: မြန်မာ့ရှုခင်း မြန်မာ့စိတ်ရင်း အစင်းသိရမယ်
  // Bar 17: - #45_ 63_ 43_
  ['-', 1, { caption: '[C] မြန်မာ့ရှုခင်း မြန်မာ့စိတ်ရင်း အစင်းသိရမယ်…' }],
  ['#4', 0.5], ['5', 0.5], ['6', 0.5], ['3', 0.5], ['4', 0.5], ['3', 0.5],
  // Bar 18: % (repeat bar 17)
  ['-', 1], ['#4', 0.5], ['5', 0.5], ['6', 0.5], ['3', 0.5], ['4', 0.5], ['3', 0.5],
  // Bar 19: - 56_ 76_ #43_
  ['-', 1], ['5', 0.5], ['6', 0.5], ['7', 0.5], ['6', 0.5], ['#4', 0.5], ['3', 0.5],
  // Bar 20: 65_ 67_ 65_ 32_
  ['6', 0.5], ['5', 0.5], ['6', 0.5], ['7', 0.5], ['6', 0.5], ['5', 0.5], ['3', 0.5], ['2', 0.5],
  // Bar 21: 1 - - - (Final cadence)
  ['1', 4, { bass: true, vibrato: true }],
];

const MYANMA_SEIK_YIN_STEPS: DemoStep[] = compileJianpuScore(MYANMA_SEIK_YIN_JIANPU, 108);

/**
 * Traditional Burmese Kyo-inspired phrase showcasing open octaves,
 * cascading pentatonic arpeggios, left-hand stopped tones (+1, +2),
 * and an expressive pitch-bend cadence.
 */
const DEMO_KYO_PHRASE_STEPS: DemoStep[] = [
  { delayMs: 0, strings: [2, 12], caption: 'ကြိုးသီချင်း · Classical Kyo Opening (ညှင်းလုံး)' },
  { delayMs: 420, strings: [7] },
  { delayMs: 260, strings: [8] },
  { delayMs: 260, strings: [9] },
  { delayMs: 360, strings: [9], stopSemitones: 1 },
  { delayMs: 340, strings: [9] },
  { delayMs: 240, strings: [8] },
  { delayMs: 240, strings: [7] },
  { delayMs: 360, strings: [0, 10] },
  { delayMs: 320, strings: [11] },
  { delayMs: 220, strings: [12] },
  { delayMs: 220, strings: [13] },
  { delayMs: 220, strings: [14] },
  { delayMs: 220, strings: [15] },
  { delayMs: 460, strings: [14] },
  { delayMs: 220, strings: [13] },
  { delayMs: 240, strings: [12] },
  { delayMs: 280, strings: [11], stopSemitones: 2 },
  { delayMs: 360, strings: [11], bend: true },
  { delayMs: 440, strings: [10] },
  { delayMs: 380, strings: [2, 7] },
  { delayMs: 280, strings: [8] },
  { delayMs: 240, strings: [10] },
  { delayMs: 240, strings: [12] },
  { delayMs: 300, strings: [13], vibrato: true },
  { delayMs: 520, strings: [12] },
  { delayMs: 240, strings: [10] },
  { delayMs: 240, strings: [8] },
  { delayMs: 380, strings: [2] },
  { delayMs: 95, strings: [5] },
  { delayMs: 95, strings: [7] },
  { delayMs: 95, strings: [9] },
  { delayMs: 95, strings: [10] },
  { delayMs: 95, strings: [12] },
  { delayMs: 110, strings: [15], vibrato: true },
];

export const DEMO_SONGS: Record<DemoSongId, DemoSongDefinition> = {
  'myanma-seik-yin': {
    id: 'myanma-seik-yin',
    titleMm: 'မြန်မာ့စိတ်ရင်း မြန်မာ့ရှုခင်း',
    titleEn: 'Myanma Seik-yin Myanma Shukhin',
    composerMm: 'စန္ဒရားလှထွဋ် · စောင်းတီးလုံး',
    modeId: 'hnyin-lon',
    steps: MYANMA_SEIK_YIN_STEPS,
  },
  'kyo-phrase': {
    id: 'kyo-phrase',
    titleMm: 'ကြိုးသီချင်း (အစချီ)',
    titleEn: 'Classical Kyo Phrase',
    composerMm: 'မဟာဂီတ · ညှင်းလုံး',
    modeId: 'hnyin-lon',
    steps: DEMO_KYO_PHRASE_STEPS,
  },
};
