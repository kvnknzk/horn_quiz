/**
 * View router & shared application state for horn_quiz.
 */

import { unlockAudio } from './audio.js';
import { createTranspositionQuiz } from './transposition.js';
import { createFingeringQuiz } from './fingering.js';
import { createMixedQuiz } from './mixed.js';

const views = {
  landing: document.getElementById('view-landing'),
  transposition: document.getElementById('view-transposition'),
  fingering: document.getElementById('view-fingering'),
  mixed: document.getElementById('view-mixed'),
};

const quizControllers = {};

function showView(name) {
  for (const [key, el] of Object.entries(views)) {
    const active = key === name;
    el.hidden = !active;
    el.classList.toggle('is-active', active);
  }
}

function navigateTo(route) {
  for (const controller of Object.values(quizControllers)) {
    controller.leave?.();
  }

  if (route === 'transposition' || route === 'fingering' || route === 'mixed') {
    showView(route);
    quizControllers[route].enter();
    return;
  }

  showView('landing');
}

function init() {
  quizControllers.transposition = createTranspositionQuiz({
    onBack: () => navigateTo('landing'),
  });
  quizControllers.fingering = createFingeringQuiz({
    onBack: () => navigateTo('landing'),
  });
  quizControllers.mixed = createMixedQuiz({
    onBack: () => navigateTo('landing'),
  });

  const btnTransposition = document.getElementById('btn-launch-transposition');
  btnTransposition?.addEventListener('click', () => {
    unlockAudio();
    navigateTo('transposition');
  });

  const btnFingering = document.getElementById('btn-launch-fingering');
  btnFingering?.addEventListener('click', () => {
    unlockAudio();
    navigateTo('fingering');
  });

  const btnMixed = document.getElementById('btn-launch-mixed');
  btnMixed?.addEventListener('click', () => {
    unlockAudio();
    navigateTo('mixed');
  });

  showView('landing');
}

init();
