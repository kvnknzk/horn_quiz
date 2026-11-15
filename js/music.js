/**
 * Pitch-class math, extensible horn transposition logic, note generation,
 * and VexFlow single-note SVG staff renderer.
 */

const DIATONIC_LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

const LETTER_TO_SEMITONE = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const ACCIDENTAL_OFFSET = {
  '': 0,
  '#': 1,
  b: -1,
};

const DISPLAY_ACCIDENTAL = {
  '': '',
  '#': '♯',
  b: '♭',
};

const PITCH_CLASS_FALLBACK = [
  { letter: 'C', accidental: '' },
  { letter: 'C', accidental: '#' },
  { letter: 'D', accidental: '' },
  { letter: 'E', accidental: 'b' },
  { letter: 'E', accidental: '' },
  { letter: 'F', accidental: '' },
  { letter: 'F', accidental: '#' },
  { letter: 'G', accidental: '' },
  { letter: 'A', accidental: 'b' },
  { letter: 'A', accidental: '' },
  { letter: 'B', accidental: 'b' },
  { letter: 'B', accidental: '' },
];

/**
 * Extensible registry of horn keys.
 * `semitones` is sounding pitch minus written pitch.
 * `diatonicSteps` is letter-name steps from written pitch to sounding pitch.
 */
export const HORN_KEYS = {
  F: {
    id: 'F',
    label: 'F',
    optionLabel: 'F',
    shortName: 'Horn in F',
    fullName: 'Horn in F',
    semitones: -7,
    diatonicSteps: -4,
  },
  Eb: {
    id: 'Eb',
    label: 'E♭',
    optionLabel: 'E♭ (Es)',
    shortName: 'Horn in E♭',
    fullName: 'Horn in E♭ (Es)',
    semitones: -9,
    diatonicSteps: -5,
  },
};

export const GERMAN_PITCH_CLASSES = [
  { pc: 0, label: 'C', sharp: 'C', flat: null },
  { pc: 1, label: 'Cis / Des', sharp: 'Cis', flat: 'Des' },
  { pc: 2, label: 'D', sharp: 'D', flat: null },
  { pc: 3, label: 'Dis / Es', sharp: 'Dis', flat: 'Es' },
  { pc: 4, label: 'E', sharp: 'E', flat: null },
  { pc: 5, label: 'F', sharp: 'F', flat: null },
  { pc: 6, label: 'Fis / Ges', sharp: 'Fis', flat: 'Ges' },
  { pc: 7, label: 'G', sharp: 'G', flat: null },
  { pc: 8, label: 'Gis / As', sharp: 'Gis', flat: 'As' },
  { pc: 9, label: 'A', sharp: 'A', flat: null },
  { pc: 10, label: 'Ais / B', sharp: 'Ais', flat: 'B' },
  { pc: 11, label: 'H', sharp: 'H', flat: null },
];

export const CLEF_CONFIG = {
  treble: {
    id: 'treble',
    label: 'Treble',
    minMidi: 55, // G3
    maxMidi: 84, // C6
  },
  bass: {
    id: 'bass',
    label: 'Bass',
    minMidi: 43, // G2
    maxMidi: 62, // D4
  },
};

const VALID_ACCIDENTALS_FOR_LETTER = {
  C: ['', '#'],
  D: ['', 'b', '#'],
  E: ['', 'b'],
  F: ['', '#'],
  G: ['', 'b', '#'],
  A: ['', 'b', '#'],
  B: ['', 'b'],
};

export function noteToMidi(letter, accidental, octave) {
  const base = LETTER_TO_SEMITONE[letter];
  const offset = ACCIDENTAL_OFFSET[accidental] ?? 0;
  return (octave + 1) * 12 + base + offset;
}

export function pitchClassFromParts(letter, accidental = '') {
  const base = LETTER_TO_SEMITONE[letter];
  if (base === undefined) return -1;
  const offset = ACCIDENTAL_OFFSET[accidental] ?? 0;
  return (((base + offset) % 12) + 12) % 12;
}

export function formatNoteName(letter, accidental = '') {
  return `${letter}${DISPLAY_ACCIDENTAL[accidental] ?? ''}`;
}

export function formatGermanNoteName(letter, accidental = '') {
  if (accidental === '#') {
    return `${letter === 'B' ? 'H' : letter}is`;
  }
  if (accidental === 'b') {
    if (letter === 'B') return 'B';
    if (letter === 'E') return 'Es';
    if (letter === 'A') return 'As';
    return `${letter}es`;
  }
  return letter === 'B' ? 'H' : letter;
}

export function formatNoteWithOctave(note) {
  return `${formatNoteName(note.letter, note.accidental)}${note.octave}`;
}

export function getLedgerLineCount(letter, octave, clef) {
  const diatonicStep = octave * 7 + DIATONIC_LETTERS.indexOf(letter);
  // Bottom and top staff lines in diatonic steps:
  // Treble: E4 (30) to F5 (38); Bass: G2 (18) to A3 (26)
  const bottomLine = clef === 'bass' ? 18 : 30;
  const topLine = clef === 'bass' ? 26 : 38;

  if (diatonicStep < bottomLine - 1) {
    return Math.floor((bottomLine - diatonicStep) / 2);
  }
  if (diatonicStep > topLine + 1) {
    return Math.floor((diatonicStep - topLine) / 2);
  }
  return 0;
}

function weightForLedgerLines(ledgerLines) {
  if (ledgerLines === 0) return 4;
  if (ledgerLines === 1) return 1;
  return 0.4;
}

function buildClefPool(clef) {
  const config = CLEF_CONFIG[clef] ?? CLEF_CONFIG.treble;
  const pool = [];

  for (let octave = 2; octave <= 6; octave += 1) {
    for (const letter of DIATONIC_LETTERS) {
      for (const accidental of VALID_ACCIDENTALS_FOR_LETTER[letter]) {
        const midi = noteToMidi(letter, accidental, octave);
        if (midi >= config.minMidi && midi <= config.maxMidi) {
          const ledgerLines = getLedgerLineCount(letter, octave, clef);
          pool.push({
            letter,
            accidental,
            octave,
            midi,
            pitchClass: ((midi % 12) + 12) % 12,
            ledgerLines,
            weight: weightForLedgerLines(ledgerLines),
            id: `${letter}${accidental}${octave}`,
          });
        }
      }
    }
  }

  return pool;
}

const CLEF_POOLS = {
  treble: buildClefPool('treble'),
  bass: buildClefPool('bass'),
};

/**
 * Transpose a written note to sounding concert pitch for the given horn key.
 */
export function transposeWrittenToConcert(writtenNote, hornKeyId) {
  const key = HORN_KEYS[hornKeyId] ?? HORN_KEYS.F;
  const concertMidi = writtenNote.midi + key.semitones;
  const concertPitchClass = ((concertMidi % 12) + 12) % 12;

  const writtenLetterIdx = DIATONIC_LETTERS.indexOf(writtenNote.letter);
  const totalSteps = writtenLetterIdx + key.diatonicSteps;
  const concertLetterIdx = ((totalSteps % 7) + 7) % 7;
  const concertLetter = DIATONIC_LETTERS[concertLetterIdx];
  const octaveDelta = Math.floor(totalSteps / 7);
  const theoreticalOctave = writtenNote.octave + octaveDelta;
  const naturalMidi = noteToMidi(concertLetter, '', theoreticalOctave);
  const accDiff = concertMidi - naturalMidi;

  let displayLetter = concertLetter;
  let displayAccidental = '';

  const isOddEdgeAccidental =
    (concertLetter === 'C' && accDiff === -1) ||
    (concertLetter === 'F' && accDiff === -1) ||
    (concertLetter === 'B' && accDiff === 1) ||
    (concertLetter === 'E' && accDiff === 1);

  if (accDiff === 0) {
    displayAccidental = '';
  } else if ((accDiff === 1 || accDiff === -1) && !isOddEdgeAccidental) {
    displayAccidental = accDiff === 1 ? '#' : 'b';
  } else {
    const fallback = PITCH_CLASS_FALLBACK[concertPitchClass];
    displayLetter = fallback.letter;
    displayAccidental = fallback.accidental;
  }

  const germanName = formatGermanNoteName(displayLetter, displayAccidental);
  const concertOctave =
    Math.round(
      (concertMidi -
        (LETTER_TO_SEMITONE[displayLetter] +
          (ACCIDENTAL_OFFSET[displayAccidental] ?? 0))) /
        12
    ) - 1;
  const germanNameWithOctave = `${germanName}${concertOctave}`;

  const pcInfo = GERMAN_PITCH_CLASSES[concertPitchClass];
  let germanFeedbackLabel = germanName;
  let germanFeedbackWithOctave = germanNameWithOctave;
  if (pcInfo?.flat) {
    const partner = germanName === pcInfo.sharp ? pcInfo.flat : pcInfo.sharp;
    germanFeedbackLabel = `${germanName} (${partner})`;
    germanFeedbackWithOctave = `${germanName}${concertOctave} (${partner}${concertOctave})`;
  }

  return {
    midi: concertMidi,
    octave: concertOctave,
    pitchClass: concertPitchClass,
    letter: displayLetter,
    accidental: displayAccidental,
    displayName: formatNoteName(displayLetter, displayAccidental),
    germanName,
    germanNameWithOctave,
    germanFeedbackLabel,
    germanFeedbackWithOctave,
  };
}

/**
 * Generate a random transposition question avoiding immediate repeats.
 */
export function generateTranspositionQuestion({
  clef = 'random',
  hornKey = 'F',
  previousWrittenId = null,
  previousConcertPitchClass = null,
} = {}) {
  const resolvedClef =
    clef === 'random' ? (Math.random() < 0.5 ? 'treble' : 'bass') : clef;
  const pool = CLEF_POOLS[resolvedClef] ?? CLEF_POOLS.treble;

  let candidates = pool.filter((note) => {
    if (previousWrittenId && note.id === previousWrittenId) return false;
    const concert = transposeWrittenToConcert(note, hornKey);
    if (
      previousConcertPitchClass !== null &&
      concert.pitchClass === previousConcertPitchClass
    ) {
      return false;
    }
    return true;
  });

  if (candidates.length === 0) {
    candidates = pool.filter((note) => note.id !== previousWrittenId);
  }
  if (candidates.length === 0) {
    candidates = pool;
  }

  const written = pickWeightedCandidate(candidates);
  const concert = transposeWrittenToConcert(written, hornKey);

  return {
    clef: resolvedClef,
    hornKey,
    written,
    concert,
  };
}

function pickWeightedCandidate(candidates) {
  let totalWeight = 0;
  for (const item of candidates) {
    totalWeight += item.weight ?? 1;
  }
  let threshold = Math.random() * totalWeight;
  for (const item of candidates) {
    threshold -= item.weight ?? 1;
    if (threshold <= 0) {
      return item;
    }
  }
  return candidates[candidates.length - 1];
}

/**
 * Check whether the user's selected pitch class matches the expected concert pitch class.
 * Enharmonic equivalents match automatically via pitch class equality.
 */
export function isEnharmonicMatch(userLetter, userAccidental, targetPitchClass) {
  const userPitchClass = pitchClassFromParts(userLetter, userAccidental);
  return userPitchClass !== -1 && userPitchClass === targetPitchClass;
}

/**
 * Standard F/B (Bb) double horn fingerings keyed by concert MIDI pitch.
 * Covers concert Bb1 (34) through F5 (77) across all treble & bass horn keys.
 */
export const HORN_FINGERINGS = {
  34: { B: ['0'], F: [] },
  35: { B: [], F: ['123'] },
  36: { B: [], F: ['13'] },
  37: { B: [], F: ['23'] },
  38: { B: [], F: ['12'] },
  39: { B: [], F: ['1'] },
  40: { B: ['123'], F: ['2'] },
  41: { B: ['13'], F: ['0'] },
  42: { B: ['23'], F: ['123'] },
  43: { B: ['12'], F: ['13'] },
  44: { B: ['1'], F: ['23'] },
  45: { B: ['2'], F: ['12'] },
  46: { B: ['0'], F: ['1'] },
  47: { B: ['123'], F: ['2'] },
  48: { B: ['13'], F: ['0'] },
  49: { B: ['23'], F: ['23'] },
  50: { B: ['12'], F: ['12'] },
  51: { B: ['1'], F: ['1'] },
  52: { B: ['2'], F: ['2'] },
  53: { B: ['0'], F: ['0'] },
  54: { B: ['23'], F: ['12'] },
  55: { B: ['12'], F: ['1'] },
  56: { B: ['1'], F: ['2'] },
  57: { B: ['2'], F: ['0'] },
  58: { B: ['0'], F: ['1'] },
  59: { B: ['12'], F: ['2'] },
  60: { B: ['1', '13'], F: ['0'] },
  61: { B: ['23', '2'], F: ['23'] },
  62: { B: ['12', '0'], F: ['12'] },
  63: { B: ['1'], F: ['1'] },
  64: { B: ['2'], F: ['2'] },
  65: { B: ['0'], F: ['0'] },
  66: { B: ['23'], F: ['12', '2'] },
  67: { B: ['12'], F: ['0', '1'] },
  68: { B: ['1'], F: ['2'] },
  69: { B: ['2'], F: ['0'] },
  70: { B: ['0'], F: ['1'] },
  71: { B: ['2', '12'], F: ['2'] },
  72: { B: ['0', '1'], F: ['0'] },
  73: { B: ['2', '23'], F: ['23', '12'] },
  74: { B: ['0', '12'], F: ['12', '1'] },
  75: { B: ['1'], F: ['1', '2'] },
  76: { B: ['2'], F: ['2', '0'] },
  77: { B: ['0'], F: ['0'] },
};

export function normalizeValves(valves) {
  const digits = Array.from(valves ?? [])
    .map((v) => Number(v))
    .filter((v) => v === 1 || v === 2 || v === 3);
  const uniqueSorted = Array.from(new Set(digits)).sort((a, b) => a - b);
  return uniqueSorted.length > 0 ? uniqueSorted.join('') : '0';
}

export function getFingeringsForMidi(concertMidi) {
  const entry = HORN_FINGERINGS[concertMidi];
  if (!entry) {
    return { B: [], F: [] };
  }
  return {
    B: [...entry.B],
    F: [...entry.F],
  };
}

export function isFingeringMatch(concertMidi, side, valves) {
  if (side !== 'B' && side !== 'F') return false;
  const entry = HORN_FINGERINGS[concertMidi];
  if (!entry) return false;
  const normalized = normalizeValves(valves);
  return entry[side].includes(normalized);
}

export function formatFingeringSummary(concertMidi) {
  const { B, F } = getFingeringsForMidi(concertMidi);
  const bText = B.length > 0 ? B.join(' / ') : '—';
  const fText = F.length > 0 ? F.join(' / ') : '—';
  return `B: ${bText}  ·  F: ${fText}`;
}

export function getConcertClef(concertNote) {
  return concertNote.midi >= 60 ? 'treble' : 'bass';
}

function showVexFlowError(container) {
  const err = document.createElement('div');
  err.className = 'staff-error';
  err.textContent =
    'Music notation library failed to load. Check your connection and reload.';
  container.appendChild(err);
}

function drawStaffNote(
  container,
  VF,
  note,
  clef,
  { width = 280, height = 200, staveWidth = 228, staveY = 46, formatInset = 88 } = {}
) {
  const { Renderer, Stave, StaveNote, Accidental, Voice, Formatter } = VF;

  const renderer = new Renderer(container, Renderer.Backends.SVG);
  renderer.resize(width, height);
  const context = renderer.getContext();

  const staveX = (width - staveWidth) / 2;
  const stave = new Stave(staveX, staveY, staveWidth);
  stave.addClef(clef);
  stave.setContext(context).draw();

  const vexKey = `${note.letter.toLowerCase()}${note.accidental}/${note.octave}`;
  const staveNote = new StaveNote({
    keys: [vexKey],
    clef,
    duration: 'w',
    alignCenter: true,
  });

  if (note.accidental) {
    staveNote.addModifier(new Accidental(note.accidental), 0);
  }

  const voice = new Voice({ numBeats: 4, beatValue: 4 });
  voice.addTickables([staveNote]);

  new Formatter().joinVoices([voice]).format([voice], staveWidth - formatInset);
  voice.draw(context, stave);

  const svg = container.querySelector('svg');
  if (svg) {
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.removeAttribute('width');
    svg.removeAttribute('height');
  }
}

/**
 * Render a single written note on a VexFlow SVG staff inside `container`.
 */
export function renderSingleNote(container, note, clef = 'treble') {
  container.innerHTML = '';

  const VF = window.VexFlow;
  if (!VF) {
    showVexFlowError(container);
    return;
  }

  drawStaffNote(container, VF, note, clef);
}

/**
 * Render both the written question note staff and the sounding concert pitch
 * note staff side-by-side inside `container`.
 */
export function renderAnswerStaves(container, question) {
  container.innerHTML = '';

  const VF = window.VexFlow;
  if (!VF) {
    showVexFlowError(container);
    return;
  }

  const keyInfo = HORN_KEYS[question.hornKey] ?? HORN_KEYS.F;
  const concertClef = getConcertClef(question.concert);
  const compactLayout = {
    width: 196,
    height: 195,
    staveWidth: 162,
    staveY: 44,
    formatInset: 72,
  };

  const writtenPane = document.createElement('div');
  writtenPane.className = 'staff-pane';

  const writtenLabel = document.createElement('span');
  writtenLabel.className = 'staff-pane-label';
  writtenLabel.textContent = keyInfo.shortName ?? keyInfo.fullName;

  const writtenSvgWrap = document.createElement('div');
  writtenSvgWrap.className = 'staff-pane-svg';
  writtenPane.append(writtenLabel, writtenSvgWrap);

  const arrow = document.createElement('span');
  arrow.className = 'staff-pair-arrow';
  arrow.setAttribute('aria-hidden', 'true');
  arrow.textContent = '→';

  const concertPane = document.createElement('div');
  concertPane.className = 'staff-pane';

  const concertLabel = document.createElement('span');
  concertLabel.className = 'staff-pane-label is-concert';
  concertLabel.textContent = 'Concert Pitch';

  const concertSvgWrap = document.createElement('div');
  concertSvgWrap.className = 'staff-pane-svg';
  concertPane.append(concertLabel, concertSvgWrap);

  container.append(writtenPane, arrow, concertPane);

  drawStaffNote(writtenSvgWrap, VF, question.written, question.clef, compactLayout);
  drawStaffNote(concertSvgWrap, VF, question.concert, concertClef, compactLayout);
}
