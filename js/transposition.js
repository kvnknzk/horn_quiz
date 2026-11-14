/**
 * Quiz 1: Transposition quiz module.
 */

import {
  HORN_KEYS,
  formatNoteName,
  generateTranspositionQuestion,
  isEnharmonicMatch,
  renderSingleNote,
} from './music.js';
import {
  isMuted,
  playConcertNote,
  toggleMuted,
  unlockAudio,
} from './audio.js';

const AUTO_ADVANCE_MS = 1300;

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
    noteButtons: Array.from(document.querySelectorAll('.note-btn[data-note]')),
    accButtons: Array.from(document.querySelectorAll('.acc-btn[data-acc]')),
    btnSubmitNext: document.getElementById('btn-submit-next'),
    submitBtnLabel: document.getElementById('submit-btn-label'),
  };

  const state = {
    active: false,
    clef: 'treble',
    hornKey: 'F',
    selectedLetter: null,
    selectedAccidental: '',
    phase: 'answering', // 'answering' | 'revealed'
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
    const isLocked = state.phase === 'revealed';

    for (const btn of els.noteButtons) {
      const active = btn.dataset.note === state.selectedLetter;
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-pressed', String(active));
      btn.disabled = isLocked;
    }

    for (const btn of els.accButtons) {
      const active = btn.dataset.acc === state.selectedAccidental;
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-pressed', String(active));
      btn.disabled = isLocked;
    }

    if (state.phase === 'revealed') {
      els.btnSubmitNext.disabled = false;
      els.btnSubmitNext.classList.add('is-next-mode');
      els.submitBtnLabel.textContent = 'Next →';
    } else {
      els.btnSubmitNext.classList.remove('is-next-mode');
      if (state.selectedLetter) {
        const preview = formatNoteName(state.selectedLetter, state.selectedAccidental);
        els.btnSubmitNext.disabled = false;
        els.submitBtnLabel.textContent = `Submit ${preview}`;
      } else {
        els.btnSubmitNext.disabled = true;
        els.submitBtnLabel.textContent = 'Select a note';
      }
    }
  }

  function clearFeedback() {
    els.feedbackBanner.classList.remove('is-correct', 'is-wrong');
    els.feedbackText.textContent = '';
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
      }, Math.min(ms, 700));
    }
  }

  function loadNextQuestion({ playAudio = true } = {}) {
    clearTimers();
    state.phase = 'answering';
    state.selectedLetter = null;
    state.selectedAccidental = '';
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

  function handleNoteSelect(letter) {
    if (state.phase !== 'answering') return;
    state.selectedLetter = letter;
    syncInputUI();
  }

  function handleAccidentalToggle(acc) {
    if (state.phase !== 'answering') return;
    state.selectedAccidental = state.selectedAccidental === acc ? '' : acc;
    syncInputUI();
  }

  function handleSubmit() {
    if (state.phase !== 'answering' || !state.selectedLetter || !state.currentQuestion) {
      return;
    }

    unlockAudio();
    state.phase = 'revealed';
    state.totalCount += 1;

    const { concert } = state.currentQuestion;
    const userDisplay = formatNoteName(state.selectedLetter, state.selectedAccidental);
    const correct = isEnharmonicMatch(
      state.selectedLetter,
      state.selectedAccidental,
      concert.pitchClass
    );

    if (correct) {
      state.correctCount += 1;
      els.feedbackBanner.classList.remove('is-wrong');
      els.feedbackBanner.classList.add('is-correct');
      const enharmonicNote =
        userDisplay !== concert.displayName ? ` (${userDisplay})` : '';
      els.feedbackText.textContent = `Correct — Concert ${concert.displayName}${enharmonicNote}`;
    } else {
      els.feedbackBanner.classList.remove('is-correct');
      els.feedbackBanner.classList.add('is-wrong');
      els.feedbackText.textContent = `Wrong — Answer: ${concert.displayName}`;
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

  function handleSubmitOrNext() {
    if (state.phase === 'answering') {
      handleSubmit();
    } else {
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

    const key = event.key;
    const upper = key.toUpperCase();

    if (['A', 'B', 'C', 'D', 'E', 'F', 'G'].includes(upper) && state.phase === 'answering') {
      event.preventDefault();
      handleNoteSelect(upper);
      return;
    }

    if (key === '-' && state.phase === 'answering') {
      event.preventDefault();
      handleAccidentalToggle('b');
      return;
    }

    if ((key === '#' || key === '=' || key === '+') && state.phase === 'answering') {
      event.preventDefault();
      handleAccidentalToggle('#');
      return;
    }

    if (key === 'Enter') {
      event.preventDefault();
      handleSubmitOrNext();
      return;
    }

    if (key === 'r' || key === 'R') {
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

  for (const btn of els.noteButtons) {
    btn.addEventListener('click', () => handleNoteSelect(btn.dataset.note));
  }

  for (const btn of els.accButtons) {
    btn.addEventListener('click', () => handleAccidentalToggle(btn.dataset.acc));
  }

  els.btnSubmitNext.addEventListener('click', handleSubmitOrNext);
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
