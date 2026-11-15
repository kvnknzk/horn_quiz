/**
 * Shared quiz controller powering all quiz modes (Transposition, Fingering, Mixed)
 * inside the single #view-quiz shell.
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

export const QUIZ_MODES = {
  transposition: {
    id: 'transposition',
    ariaLabel: 'Transposition Quiz',
    steps: ['transposition'],
  },
  fingering: {
    id: 'fingering',
    ariaLabel: 'Fingering Quiz',
    steps: ['fingering'],
  },
  mixed: {
    id: 'mixed',
    ariaLabel: 'Mixed Quiz',
    steps: ['transposition', 'fingering'],
  },
};

function createModeProgress() {
  return {
    clef: 'random',
    hornKey: 'F',
    correctCount: 0,
    totalCount: 0,
    previousWrittenId: null,
    previousConcertPitchClass: null,
  };
}

export function createQuizController({ onBack } = {}) {
  const els = {
    view: document.getElementById('view-quiz'),
    btnBack: document.getElementById('btn-quiz-back'),
    clefButtons: Array.from(
      document.querySelectorAll('#quiz-clef-switcher [data-clef]')
    ),
    keySwitcher: document.getElementById('quiz-key-switcher'),
    btnMute: document.getElementById('btn-quiz-mute'),
    stepBadge: document.getElementById('quiz-step-badge'),
    promptTask: document.getElementById('quiz-prompt-task'),
    keyContextLabel: document.getElementById('quiz-key-context-label'),
    scorePill: document.getElementById('quiz-score'),
    staffCard: document.getElementById('quiz-staff-replay-btn'),
    staffRender: document.getElementById('quiz-staff-render'),
    staffHintText: document.getElementById('quiz-staff-hint-text'),
    feedbackBanner: document.getElementById('quiz-feedback-banner'),
    feedbackText: document.getElementById('quiz-feedback-text'),
    feedbackSub: document.getElementById('quiz-feedback-sub'),
    gridStage: document.getElementById('quiz-grid-stage'),
    chromaticGrid: document.getElementById('quiz-chromatic-grid'),
    fingeringGrid: document.getElementById('quiz-fingering-grid'),
    pcButtons: Array.from(
      document.querySelectorAll('#quiz-chromatic-grid .pc-btn[data-pc]')
    ),
    sideButtons: Array.from(
      document.querySelectorAll('#quiz-fingering-grid [data-side]')
    ),
    valveButtons: Array.from(
      document.querySelectorAll('#quiz-fingering-grid [data-valve]')
    ),
    btnSubmitNext: document.getElementById('btn-quiz-submit-next'),
    submitBtnLabel: document.getElementById('quiz-submit-btn-label'),
    btnShowAnswer: document.getElementById('btn-quiz-show-answer'),
  };

  const modeProgress = {
    transposition: createModeProgress(),
    fingering: createModeProgress(),
    mixed: createModeProgress(),
  };

  const state = {
    active: false,
    modeId: 'transposition',
    stepIndex: 0,
    phase: 'answering', // 'answering' | 'wrong' | 'revealed'
    questionGraded: false,
    hadWrongAttempt: false,
    selectedPitchClass: null,
    selectedSide: null,
    selectedValves: new Set(),
    currentQuestion: null,
    autoAdvanceTimer: null,
    playingPulseTimer: null,
  };

  function currentMode() {
    return QUIZ_MODES[state.modeId] ?? QUIZ_MODES.transposition;
  }

  function currentStep() {
    const mode = currentMode();
    return mode.steps[state.stepIndex] ?? mode.steps[0];
  }

  function hasNextStep() {
    return state.stepIndex + 1 < currentMode().steps.length;
  }

  function progress() {
    return modeProgress[state.modeId];
  }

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
    const activeHornKey = progress().hornKey;
    els.keySwitcher.innerHTML = '';

    if (keys.length <= 3) {
      els.keySwitcher.className = 'segmented-control';
      for (const hornKey of keys) {
        const btn = document.createElement('button');
        btn.id = `btn-quiz-key-${hornKey.id}`;
        btn.type = 'button';
        btn.className = `seg-btn${activeHornKey === hornKey.id ? ' is-active' : ''}`;
        btn.dataset.hornKey = hornKey.id;
        btn.setAttribute('aria-pressed', String(activeHornKey === hornKey.id));
        btn.textContent = hornKey.label;
        btn.addEventListener('click', () => handleKeyChange(hornKey.id));
        els.keySwitcher.appendChild(btn);
      }
    } else {
      els.keySwitcher.className = '';
      const select = document.createElement('select');
      select.id = 'select-quiz-horn-key';
      select.className = 'key-select';
      select.setAttribute('aria-label', 'Horn key');
      for (const hornKey of keys) {
        const opt = document.createElement('option');
        opt.value = hornKey.id;
        opt.textContent = hornKey.fullName;
        opt.selected = activeHornKey === hornKey.id;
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
    const mode = currentMode();
    const ms = progress();
    const step = currentStep();

    els.view.setAttribute('aria-label', mode.ariaLabel);

    for (const btn of els.clefButtons) {
      const active = btn.dataset.clef === ms.clef;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    const keyButtons = els.keySwitcher.querySelectorAll('[data-horn-key]');
    keyButtons.forEach((btn) => {
      const active = btn.dataset.hornKey === ms.hornKey;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    const keySelect = els.keySwitcher.querySelector('select');
    if (keySelect) {
      keySelect.value = ms.hornKey;
    }

    const isMultiStep = mode.steps.length > 1;
    els.gridStage.classList.toggle('is-mixed-mode', isMultiStep);
    els.stepBadge.hidden = !isMultiStep;
    if (isMultiStep) {
      els.stepBadge.textContent = `${state.stepIndex + 1}/${mode.steps.length}`;
    }

    els.promptTask.textContent =
      step === 'transposition' ? 'Concert pitch for' : 'Fingering for';

    const activeKeyObj = HORN_KEYS[ms.hornKey] ?? HORN_KEYS.F;
    els.keyContextLabel.textContent = activeKeyObj.fullName;
    els.scorePill.textContent = `${ms.correctCount} / ${ms.totalCount}`;
  }

  function syncInputUI() {
    const isLocked = state.phase === 'revealed';
    const isTransposition = currentStep() === 'transposition';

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
      els.submitBtnLabel.textContent = hasNextStep() ? 'Fingering →' : 'Next →';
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

  function renderQuestionStaff() {
    if (!state.currentQuestion) return;
    renderSingleNote(
      els.staffRender,
      state.currentQuestion.written,
      state.currentQuestion.clef
    );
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
    const advanceMs = hasNextStep() ? STEP_ADVANCE_MS : NEXT_NOTE_ADVANCE_MS;

    els.feedbackBanner.classList.remove('is-correct', 'is-wrong', 'is-answer');
    els.feedbackBanner.classList.add(mode === 'correct' ? 'is-correct' : 'is-answer');
    els.feedbackBanner.style.setProperty('--auto-advance-ms', `${advanceMs}ms`);
    els.feedbackText.textContent = `${prefix} — Concert ${concert.germanFeedbackWithOctave}`;

    if (hasNextStep()) {
      els.feedbackSub.textContent = 'Next: Fingering for this note';
    } else {
      els.feedbackSub.textContent = formatFingeringSummary(concert.midi);
    }
    els.feedbackSub.hidden = false;
  }

  function showWrongBanner() {
    els.feedbackBanner.classList.remove('is-correct', 'is-answer');
    els.feedbackBanner.classList.add('is-wrong');
    els.feedbackText.textContent = 'Wrong — try again or show the answer';
    els.feedbackSub.textContent = '';
    els.feedbackSub.hidden = true;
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

  function resetStepInputState(nextStepIndex) {
    state.stepIndex = nextStepIndex;
    state.phase = 'answering';
    state.questionGraded = false;
    state.hadWrongAttempt = false;
    state.selectedPitchClass = null;
    state.selectedSide = null;
    state.selectedValves.clear();
    clearFeedback();
  }

  function loadNextQuestion({ playAudio = true } = {}) {
    clearTimers();
    resetStepInputState(0);

    const ms = progress();
    const question = generateTranspositionQuestion({
      clef: ms.clef,
      hornKey: ms.hornKey,
      previousWrittenId: ms.previousWrittenId,
      previousConcertPitchClass: ms.previousConcertPitchClass,
    });

    state.currentQuestion = question;
    ms.previousWrittenId = question.written.id;
    ms.previousConcertPitchClass = question.concert.pitchClass;

    renderQuestionStaff();
    syncTopControlsUI();
    syncInputUI();

    if (playAudio && !isMuted()) {
      playCurrentPitch();
    }
  }

  function startStep(nextStepIndex) {
    if (!state.currentQuestion) return;
    clearTimers();
    resetStepInputState(nextStepIndex);
    syncTopControlsUI();
    syncInputUI();
  }

  function advanceStepOrQuestion() {
    if (hasNextStep()) {
      startStep(state.stepIndex + 1);
    } else {
      loadNextQuestion({ playAudio: true });
    }
  }

  function handleClefChange(nextClef) {
    const ms = progress();
    if (nextClef === ms.clef) return;
    unlockAudio();
    ms.clef = nextClef;
    loadNextQuestion({ playAudio: true });
  }

  function handleKeyChange(nextKey) {
    const ms = progress();
    if (!HORN_KEYS[nextKey] || nextKey === ms.hornKey) return;
    unlockAudio();
    ms.hornKey = nextKey;
    loadNextQuestion({ playAudio: true });
  }

  function handlePitchClassSelect(pc) {
    if (currentStep() !== 'transposition' || state.phase === 'revealed') return;
    if (state.phase === 'wrong') {
      state.phase = 'answering';
      clearFeedback();
    }
    state.selectedPitchClass = pc;
    syncInputUI();
  }

  function handleSideSelect(side) {
    if (currentStep() !== 'fingering' || state.phase === 'revealed') return;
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
    if (currentStep() !== 'fingering' || state.phase === 'revealed') return;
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
    if (currentStep() !== 'fingering' || state.phase === 'revealed') return;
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

    const isTransposition = currentStep() === 'transposition';
    if (isTransposition && state.selectedPitchClass === null) return;
    if (!isTransposition && state.selectedSide === null) return;

    unlockAudio();

    const ms = progress();
    if (!state.questionGraded) {
      ms.totalCount += 1;
      state.questionGraded = true;
    }

    const { concert } = state.currentQuestion;
    const correct = isTransposition
      ? state.selectedPitchClass === concert.pitchClass
      : isFingeringMatch(concert.midi, state.selectedSide, state.selectedValves);

    if (correct) {
      state.phase = 'revealed';
      if (!state.hadWrongAttempt) {
        ms.correctCount += 1;
      }
      showAnswerBanner('correct');
    } else {
      state.hadWrongAttempt = true;
      state.phase = 'wrong';
      if (isTransposition) {
        state.selectedPitchClass = null;
      }
      showWrongBanner();
    }

    syncTopControlsUI();
    syncInputUI();

    if (!isMuted()) {
      playCurrentPitch();
    }

    if (correct) {
      const expectedMode = state.modeId;
      const expectedStepIndex = state.stepIndex;
      const delayMs = hasNextStep() ? STEP_ADVANCE_MS : NEXT_NOTE_ADVANCE_MS;
      state.autoAdvanceTimer = window.setTimeout(() => {
        if (
          state.active &&
          state.phase === 'revealed' &&
          state.modeId === expectedMode &&
          state.stepIndex === expectedStepIndex
        ) {
          advanceStepOrQuestion();
        }
      }, delayMs);
    }
  }

  function handleShowAnswer() {
    if (state.phase === 'revealed' || !state.hadWrongAttempt || !state.currentQuestion) {
      return;
    }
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
      advanceStepOrQuestion();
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
      if (currentStep() === 'transposition') {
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
    enter(modeId = 'transposition') {
      state.modeId = QUIZ_MODES[modeId] ? modeId : 'transposition';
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
