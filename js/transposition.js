/**
 * Quiz 1: Transposition quiz module (Northern European 12-note chromatic grid).
 */

import {
  GERMAN_PITCH_CLASSES,
  HORN_KEYS,
  formatFingeringSummary,
  generateTranspositionQuestion,
  renderSingleNote,
} from './music.js';
import {
  isMuted,
  playConcertNote,
  toggleMuted,
  unlockAudio,
} from './audio.js';

const AUTO_ADVANCE_MS = 2200;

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

export function createTranspositionQuiz({ onBack }) {
  const els = {
    view: document.getElementById('view-transposition'),
    btnBack: document.getElementById('btn-back-home'),
    clefButtons: Array.from(document.querySelectorAll('#clef-switcher [data-clef]')),
    keySwitcher: document.getElementById('key-switcher'),
    btnMute: document.getElementById('btn-mute-toggle'),
    keyContextLabel: document.getElementById('key-context-label'),
    scorePill: document.getElementById('quiz-score'),
    staffCard: document.getElementById('staff-replay-btn'),
    staffRender: document.getElementById('staff-render'),
    staffHintText: document.getElementById('staff-hint-text'),
    feedbackBanner: document.getElementById('feedback-banner'),
    feedbackText: document.getElementById('feedback-text'),
    feedbackSub: document.getElementById('feedback-sub'),
    pcButtons: Array.from(document.querySelectorAll('.pc-btn[data-pc]')),
    btnSubmitNext: document.getElementById('btn-submit-next'),
    submitBtnLabel: document.getElementById('submit-btn-label'),
    wrongActions: document.getElementById('wrong-actions'),
    btnRetry: document.getElementById('btn-retry'),
    btnShowAnswer: document.getElementById('btn-show-answer'),
  };

  const state = {
    active: false,
    clef: 'random',
    hornKey: 'F',
    selectedPitchClass: null,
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
        btn.id = `btn-key-${hornKey.id}`;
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
      select.id = 'select-horn-key';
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

    const activeKeyObj = HORN_KEYS[state.hornKey] ?? HORN_KEYS.F;
    els.keyContextLabel.textContent = activeKeyObj.fullName;
    els.scorePill.textContent = `${state.correctCount} / ${state.totalCount}`;
  }

  function syncInputUI() {
    const isLocked = state.phase !== 'answering';

    for (const btn of els.pcButtons) {
      const pc = Number(btn.dataset.pc);
      const active = pc === state.selectedPitchClass;
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-pressed', String(active));
      btn.disabled = isLocked;
    }

    if (state.phase === 'wrong') {
      els.btnSubmitNext.hidden = true;
      els.wrongActions.hidden = false;
      return;
    }

    els.wrongActions.hidden = true;
    els.btnSubmitNext.hidden = false;

    if (state.phase === 'revealed') {
      els.btnSubmitNext.disabled = false;
      els.btnSubmitNext.classList.add('is-next-mode');
      els.submitBtnLabel.textContent = 'Next →';
    } else {
      els.btnSubmitNext.classList.remove('is-next-mode');
      if (state.selectedPitchClass !== null) {
        const pcInfo = GERMAN_PITCH_CLASSES[state.selectedPitchClass];
        els.btnSubmitNext.disabled = false;
        els.submitBtnLabel.textContent = `Submit ${pcInfo.label}`;
      } else {
        els.btnSubmitNext.disabled = true;
        els.submitBtnLabel.textContent = 'Select a note';
      }
    }
  }

  function clearFeedback() {
    els.feedbackBanner.classList.remove('is-correct', 'is-wrong', 'is-answer');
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
    els.feedbackSub.textContent = formatFingeringSummary(concert.midi);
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
    state.phase = 'answering';
    state.questionGraded = false;
    state.hadWrongAttempt = false;
    state.selectedPitchClass = null;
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
    if (state.phase !== 'answering') return;
    state.selectedPitchClass = pc;
    syncInputUI();
  }

  function handleSubmit() {
    if (
      state.phase !== 'answering' ||
      state.selectedPitchClass === null ||
      !state.currentQuestion
    ) {
      return;
    }

    unlockAudio();

    if (!state.questionGraded) {
      state.totalCount += 1;
      state.questionGraded = true;
    }

    const { concert } = state.currentQuestion;
    const correct = state.selectedPitchClass === concert.pitchClass;

    if (correct) {
      state.phase = 'revealed';
      if (!state.hadWrongAttempt) {
        state.correctCount += 1;
      }
      showAnswerBanner('correct');
    } else {
      state.hadWrongAttempt = true;
      state.phase = 'wrong';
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
      state.autoAdvanceTimer = window.setTimeout(() => {
        if (state.active && state.phase === 'revealed') {
          loadNextQuestion({ playAudio: true });
        }
      }, AUTO_ADVANCE_MS);
    }
  }

  function handleRetry() {
    if (state.phase !== 'wrong') return;
    clearTimers();
    state.phase = 'answering';
    state.selectedPitchClass = null;
    clearFeedback();
    syncInputUI();
  }

  function handleShowAnswer() {
    if (state.phase !== 'wrong' || !state.currentQuestion) return;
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
      loadNextQuestion({ playAudio: true });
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

    if (lower in KEY_TO_PITCH_CLASS && state.phase === 'answering') {
      event.preventDefault();
      handlePitchClassSelect(KEY_TO_PITCH_CLASS[lower]);
      return;
    }

    if (event.key === 'Enter') {
      if (event.target === els.btnRetry || event.target === els.btnShowAnswer) {
        return;
      }
      event.preventDefault();
      if (state.phase === 'wrong') {
        handleRetry();
      } else {
        handleSubmitOrNext();
      }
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

  els.btnSubmitNext.addEventListener('click', handleSubmitOrNext);
  els.btnRetry.addEventListener('click', handleRetry);
  els.btnShowAnswer.addEventListener('click', handleShowAnswer);
  window.addEventListener('keydown', handleKeyDown);

  return {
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
