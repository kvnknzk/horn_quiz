/**
 * Quiz 3: Mixed mode quiz module.
 * Alternates between Transposition (Step 1/2) and Fingering (Step 2/2)
 * on the same written note before advancing to a new note.
 */

import {
  GERMAN_PITCH_CLASSES,
  HORN_KEYS,
  formatFingeringSummary,
  generateTranspositionQuestion,
  isFingeringMatch,
  normalizeValves,
  renderSingleNote,
} from './music.js';
import {
  isMuted,
  playConcertNote,
  toggleMuted,
  unlockAudio,
} from './audio.js';

const STEP_ADVANCE_MS = 1500;
const NEXT_NOTE_ADVANCE_MS = 2200;

const KEY_TO_PITCH_CLASS = {
  c: 0,
  d: 2,
  e: 4,
  f: 5,
  g: 7,
  a: 9,
  b: 10, // German B = Bb
  h: 11, // German H = B natural
};

export function createMixedQuiz({ onBack } = {}) {
  const els = {
    view: document.getElementById('view-mixed'),
    btnBack: document.getElementById('btn-mixed-back-home'),
    clefButtons: Array.from(
      document.querySelectorAll('#mixed-clef-switcher [data-clef]')
    ),
    keySwitcher: document.getElementById('mixed-key-switcher'),
    btnMute: document.getElementById('btn-mixed-mute-toggle'),
    stepBadge: document.getElementById('mixed-step-badge'),
    promptTask: document.getElementById('mixed-prompt-task'),
    keyContextLabel: document.getElementById('mixed-key-context-label'),
    scorePill: document.getElementById('mixed-score'),
    staffCard: document.getElementById('mixed-staff-replay-btn'),
    staffRender: document.getElementById('mixed-staff-render'),
    staffHintText: document.getElementById('mixed-staff-hint-text'),
    feedbackBanner: document.getElementById('mixed-feedback-banner'),
    feedbackText: document.getElementById('mixed-feedback-text'),
    feedbackSub: document.getElementById('mixed-feedback-sub'),
    chromaticGrid: document.getElementById('mixed-chromatic-grid'),
    fingeringGrid: document.getElementById('mixed-fingering-grid'),
    pcButtons: Array.from(
      document.querySelectorAll('#mixed-chromatic-grid .pc-btn[data-pc]')
    ),
    sideButtons: Array.from(
      document.querySelectorAll('#mixed-fingering-grid [data-side]')
    ),
    valveButtons: Array.from(
      document.querySelectorAll('#mixed-fingering-grid [data-valve]')
    ),
    btnSubmitNext: document.getElementById('btn-mixed-submit-next'),
    submitBtnLabel: document.getElementById('mixed-submit-btn-label'),
    btnShowAnswer: document.getElementById('btn-mixed-show-answer'),
  };

  const state = {
    active: false,
    clef: 'random',
    hornKey: 'F',
    step: 'transposition', // 'transposition' | 'fingering'
    selectedPitchClass: null,
    selectedSide: null,
    selectedValves: new Set(),
    phase: 'answering', // 'answering' | 'wrong' | 'revealed'
    questionGraded: false,
    hadWrongAttempt: false,
    currentQuestion: null,
    previousWrittenId: null,
    previousConcertPitchClass: null,
    correctCount: 0,
    totalCount: 0,
    autoAdvanceTimer: null,
    playingPulseTimer: null,
  };

  function clearTimers() {
    if (state.autoAdvanceTimer) {
      window.clearTimeout(state.autoAdvanceTimer);
      state.autoAdvanceTimer = null;
    }
    if (state.playingPulseTimer) {
      window.clearTimeout(state.playingPulseTimer);
      state.playingPulseTimer = null;
    }
    els.staffCard.classList.remove('is-playing');
  }

  function renderKeySwitcher() {
    const keys = Object.values(HORN_KEYS);
    els.keySwitcher.innerHTML = '';

    if (keys.length <= 3) {
      els.keySwitcher.className = 'segmented-control';
      for (const hornKey of keys) {
        const btn = document.createElement('button');
        btn.id = `btn-mixed-key-${hornKey.id}`;
        btn.type = 'button';
        btn.className = `seg-btn${state.hornKey === hornKey.id ? ' is-active' : ''}`;
        btn.dataset.hornKey = hornKey.id;
        btn.setAttribute('aria-pressed', String(state.hornKey === hornKey.id));
        btn.textContent = hornKey.label;
        btn.addEventListener('click', () => handleKeyChange(hornKey.id));
        els.keySwitcher.appendChild(btn);
      }
    } else {
      els.keySwitcher.className = '';
      const select = document.createElement('select');
      select.id = 'select-mixed-horn-key';
      select.className = 'key-select';
      select.setAttribute('aria-label', 'Horn key');
      for (const hornKey of keys) {
        const opt = document.createElement('option');
        opt.value = hornKey.id;
        opt.textContent = hornKey.fullName;
        opt.selected = state.hornKey === hornKey.id;
        select.appendChild(opt);
      }
      select.addEventListener('change', (e) => handleKeyChange(e.target.value));
      els.keySwitcher.appendChild(select);
    }
  }

  function syncMuteUI() {
    const muted = isMuted();
    els.btnMute.classList.toggle('is-muted', muted);
    els.btnMute.setAttribute('aria-pressed', String(muted));
    els.btnMute.setAttribute('aria-label', muted ? 'Unmute audio' : 'Mute audio');
    els.staffHintText.textContent = muted ? 'Audio muted' : 'Tap staff to hear';
  }

  function syncTopControlsUI() {
    for (const btn of els.clefButtons) {
      const active = btn.dataset.clef === state.clef;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    const keyButtons = els.keySwitcher.querySelectorAll('[data-horn-key]');
    keyButtons.forEach((btn) => {
      const active = btn.dataset.hornKey === state.hornKey;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    const keySelect = els.keySwitcher.querySelector('select');
    if (keySelect) {
      keySelect.value = state.hornKey;
    }

    const isTransposition = state.step === 'transposition';
    els.stepBadge.textContent = isTransposition ? '1/2' : '2/2';
    els.promptTask.textContent = isTransposition
      ? 'Concert pitch for'
      : 'Fingering for';

    const activeKeyObj = HORN_KEYS[state.hornKey] ?? HORN_KEYS.F;
    els.keyContextLabel.textContent = activeKeyObj.fullName;
    els.scorePill.textContent = `${state.correctCount} / ${state.totalCount}`;
  }

  function syncInputUI() {
    const isLocked = state.phase === 'revealed';
    const isTransposition = state.step === 'transposition';

    els.chromaticGrid.hidden = !isTransposition;
    els.fingeringGrid.hidden = isTransposition;

    for (const btn of els.pcButtons) {
      const pc = Number(btn.dataset.pc);
      const active = pc === state.selectedPitchClass;
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-pressed', String(active));
      btn.disabled = isLocked || !isTransposition;
    }

    for (const btn of els.sideButtons) {
      const active = btn.dataset.side === state.selectedSide;
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-pressed', String(active));
      btn.disabled = isLocked || isTransposition;
    }

    for (const btn of els.valveButtons) {
      const valve = Number(btn.dataset.valve);
      const active = state.selectedValves.has(valve);
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-pressed', String(active));
      btn.disabled = isLocked || isTransposition;
    }

    els.btnShowAnswer.hidden = !state.hadWrongAttempt || state.phase === 'revealed';
    els.btnSubmitNext.hidden = false;

    if (state.phase === 'revealed') {
      els.btnSubmitNext.disabled = false;
      els.btnSubmitNext.classList.add('is-next-mode');
      els.submitBtnLabel.textContent = isTransposition ? 'Fingering →' : 'Next →';
      return;
    }

    els.btnSubmitNext.classList.remove('is-next-mode');

    if (isTransposition) {
      if (state.selectedPitchClass !== null) {
        const pcInfo = GERMAN_PITCH_CLASSES[state.selectedPitchClass];
        els.btnSubmitNext.disabled = false;
        els.submitBtnLabel.textContent = `Submit ${pcInfo.label}`;
      } else {
        els.btnSubmitNext.disabled = true;
        els.submitBtnLabel.textContent = 'Select a note';
      }
    } else if (state.selectedSide !== null) {
      const valvesText = normalizeValves(state.selectedValves);
      els.btnSubmitNext.disabled = state.phase === 'wrong';
      els.submitBtnLabel.textContent = `Submit ${state.selectedSide} ${valvesText}`;
    } else {
      els.btnSubmitNext.disabled = true;
      els.submitBtnLabel.textContent = 'Select B or F';
    }
  }

  function clearFeedback() {
    els.feedbackBanner.classList.remove('is-correct', 'is-wrong', 'is-answer');
    els.feedbackBanner.style.removeProperty('--auto-advance-ms');
    els.feedbackText.textContent = '';
    els.feedbackSub.textContent = '';
    els.feedbackSub.hidden = true;
  }

  function showAnswerBanner(mode) {
    if (!state.currentQuestion) return;
    const { concert } = state.currentQuestion;
    const prefix = mode === 'correct' ? 'Correct' : 'Answer';

    els.feedbackBanner.classList.remove('is-correct', 'is-wrong', 'is-answer');
    els.feedbackBanner.classList.add(mode === 'correct' ? 'is-correct' : 'is-answer');
    els.feedbackText.textContent = `${prefix} — Concert ${concert.germanFeedbackWithOctave}`;

    if (state.step === 'transposition') {
      els.feedbackBanner.style.setProperty('--auto-advance-ms', `${STEP_ADVANCE_MS}ms`);
      els.feedbackSub.textContent = 'Next: Fingering for this note';
    } else {
      els.feedbackBanner.style.setProperty('--auto-advance-ms', `${NEXT_NOTE_ADVANCE_MS}ms`);
      els.feedbackSub.textContent = formatFingeringSummary(concert.midi);
    }
    els.feedbackSub.hidden = false;
  }

  function playCurrentPitch({ force = false } = {}) {
    if (!state.currentQuestion) return;
    const ms = playConcertNote(state.currentQuestion.concert.midi, { force });
    if (ms > 0) {
      if (state.playingPulseTimer) {
        window.clearTimeout(state.playingPulseTimer);
      }
      els.staffCard.classList.add('is-playing');
      state.playingPulseTimer = window.setTimeout(() => {
        els.staffCard.classList.remove('is-playing');
        state.playingPulseTimer = null;
      }, Math.min(ms, 1300));
    }
  }

  function loadNextQuestion({ playAudio = true } = {}) {
    clearTimers();
    state.step = 'transposition';
    state.phase = 'answering';
    state.questionGraded = false;
    state.hadWrongAttempt = false;
    state.selectedPitchClass = null;
    state.selectedSide = null;
    state.selectedValves.clear();
    clearFeedback();

    const question = generateTranspositionQuestion({
      clef: state.clef,
      hornKey: state.hornKey,
      previousWrittenId: state.previousWrittenId,
      previousConcertPitchClass: state.previousConcertPitchClass,
    });

    state.currentQuestion = question;
    state.previousWrittenId = question.written.id;
    state.previousConcertPitchClass = question.concert.pitchClass;

    renderSingleNote(els.staffRender, question.written, question.clef);
    syncTopControlsUI();
    syncInputUI();

    if (playAudio && !isMuted()) {
      playCurrentPitch();
    }
  }

  function startFingeringStep() {
    if (!state.currentQuestion) return;
    clearTimers();
    state.step = 'fingering';
    state.phase = 'answering';
    state.questionGraded = false;
    state.hadWrongAttempt = false;
    state.selectedSide = null;
    state.selectedValves.clear();
    clearFeedback();

    syncTopControlsUI();
    syncInputUI();
  }

  function handleClefChange(nextClef) {
    if (nextClef === state.clef) return;
    unlockAudio();
    state.clef = nextClef;
    loadNextQuestion({ playAudio: true });
  }

  function handleKeyChange(nextKey) {
    if (!HORN_KEYS[nextKey] || nextKey === state.hornKey) return;
    unlockAudio();
    state.hornKey = nextKey;
    loadNextQuestion({ playAudio: true });
  }

  function handlePitchClassSelect(pc) {
    if (state.step !== 'transposition' || state.phase === 'revealed') return;
    if (state.phase === 'wrong') {
      state.phase = 'answering';
      clearFeedback();
    }
    state.selectedPitchClass = pc;
    syncInputUI();
  }

  function handleSideSelect(side) {
    if (state.step !== 'fingering' || state.phase === 'revealed') return;
    if (side !== 'B' && side !== 'F') return;
    if (state.phase === 'wrong') {
      if (state.selectedSide === side) return;
      state.phase = 'answering';
      clearFeedback();
    }
    state.selectedSide = side;
    syncInputUI();
  }

  function handleValveToggle(valve) {
    if (state.step !== 'fingering' || state.phase === 'revealed') return;
    if (valve !== 1 && valve !== 2 && valve !== 3) return;
    if (state.phase === 'wrong') {
      state.phase = 'answering';
      clearFeedback();
    }
    if (state.selectedValves.has(valve)) {
      state.selectedValves.delete(valve);
    } else {
      state.selectedValves.add(valve);
    }
    syncInputUI();
  }

  function handleClearValves() {
    if (state.step !== 'fingering' || state.phase === 'revealed') return;
    if (state.phase === 'wrong') {
      if (state.selectedValves.size === 0) return;
      state.phase = 'answering';
      clearFeedback();
    }
    state.selectedValves.clear();
    syncInputUI();
  }

  function handleSubmit() {
    if (state.phase !== 'answering' || !state.currentQuestion) return;

    const isTransposition = state.step === 'transposition';
    if (isTransposition && state.selectedPitchClass === null) return;
    if (!isTransposition && state.selectedSide === null) return;

    unlockAudio();

    if (!state.questionGraded) {
      state.totalCount += 1;
      state.questionGraded = true;
    }

    const { concert } = state.currentQuestion;
    const correct = isTransposition
      ? state.selectedPitchClass === concert.pitchClass
      : isFingeringMatch(concert.midi, state.selectedSide, state.selectedValves);

    if (correct) {
      state.phase = 'revealed';
      if (!state.hadWrongAttempt) {
        state.correctCount += 1;
      }
      showAnswerBanner('correct');
    } else {
      state.hadWrongAttempt = true;
      state.phase = 'wrong';
      if (isTransposition) {
        state.selectedPitchClass = null;
      }
      els.feedbackBanner.classList.remove('is-correct', 'is-answer');
      els.feedbackBanner.classList.add('is-wrong');
      els.feedbackText.textContent = 'Wrong — try again or show the answer';
      els.feedbackSub.textContent = '';
      els.feedbackSub.hidden = true;
    }

    syncTopControlsUI();
    syncInputUI();

    if (!isMuted()) {
      playCurrentPitch();
    }

    if (correct) {
      const delayMs = isTransposition ? STEP_ADVANCE_MS : NEXT_NOTE_ADVANCE_MS;
      const expectedStep = state.step;
      state.autoAdvanceTimer = window.setTimeout(() => {
        if (state.active && state.phase === 'revealed' && state.step === expectedStep) {
          if (expectedStep === 'transposition') {
            startFingeringStep();
          } else {
            loadNextQuestion({ playAudio: true });
          }
        }
      }, delayMs);
    }
  }

  function handleShowAnswer() {
    if (state.phase === 'revealed' || !state.hadWrongAttempt || !state.currentQuestion) return;
    unlockAudio();
    state.phase = 'revealed';
    showAnswerBanner('answer');
    syncInputUI();
  }

  function handleSubmitOrNext() {
    if (state.phase === 'answering') {
      handleSubmit();
    } else if (state.phase === 'revealed') {
      unlockAudio();
      if (state.step === 'transposition') {
        startFingeringStep();
      } else {
        loadNextQuestion({ playAudio: true });
      }
    }
  }

  function handleStaffReplay() {
    unlockAudio();
    if (!isMuted()) {
      playCurrentPitch();
    }
  }

  function handleMuteToggle() {
    const nextMuted = toggleMuted();
    syncMuteUI();
    if (!nextMuted) {
      playCurrentPitch();
    }
  }

  function handleKeyDown(event) {
    if (!state.active) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const lower = event.key.toLowerCase();

    if (state.phase !== 'revealed') {
      if (state.step === 'transposition') {
        if (lower in KEY_TO_PITCH_CLASS) {
          event.preventDefault();
          handlePitchClassSelect(KEY_TO_PITCH_CLASS[lower]);
          return;
        }
      } else {
        if (lower === 'b') {
          event.preventDefault();
          handleSideSelect('B');
          return;
        }
        if (lower === 'f') {
          event.preventDefault();
          handleSideSelect('F');
          return;
        }
        if (lower === '1' || lower === '2' || lower === '3') {
          event.preventDefault();
          handleValveToggle(Number(lower));
          return;
        }
        if (lower === '0') {
          event.preventDefault();
          handleClearValves();
          return;
        }
      }
    }

    if (event.key === 'Enter') {
      if (event.target === els.btnShowAnswer) {
        return;
      }
      event.preventDefault();
      handleSubmitOrNext();
      return;
    }

    if (lower === 'r') {
      event.preventDefault();
      handleStaffReplay();
    }
  }

  // Bind UI events once
  renderKeySwitcher();

  els.btnBack.addEventListener('click', () => {
    clearTimers();
    state.active = false;
    onBack?.();
  });

  for (const btn of els.clefButtons) {
    btn.addEventListener('click', () => handleClefChange(btn.dataset.clef));
  }

  els.btnMute.addEventListener('click', handleMuteToggle);
  els.staffCard.addEventListener('click', handleStaffReplay);

  for (const btn of els.pcButtons) {
    btn.addEventListener('click', () => handlePitchClassSelect(Number(btn.dataset.pc)));
  }

  for (const btn of els.sideButtons) {
    btn.addEventListener('click', () => handleSideSelect(btn.dataset.side));
  }

  for (const btn of els.valveButtons) {
    btn.addEventListener('click', () => handleValveToggle(Number(btn.dataset.valve)));
  }

  els.btnSubmitNext.addEventListener('click', handleSubmitOrNext);
  els.btnShowAnswer.addEventListener('click', handleShowAnswer);
  window.addEventListener('keydown', handleKeyDown);

  return {
    id: 'mixed',
    available: true,
    enter() {
      state.active = true;
      syncMuteUI();
      loadNextQuestion({ playAudio: true });
    },
    leave() {
      state.active = false;
      clearTimers();
    },
  };
}
