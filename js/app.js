/**
 * View router & shared application state for horn_quiz.
 */

import { unlockAudio } from './audio.js';
import { createTranspositionQuiz } from './transposition.js';
import { createFingeringQuiz } from './fingering.js';

const views = {
  landing: document.getElementById('view-landing'),
  transposition: document.getElementById('view-transposition'),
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

  if (route === 'transposition') {
    showView('transposition');
    quizControllers.transposition.enter();
    return;
  }

  showView('landing');
}

function init() {
  quizControllers.transposition = createTranspositionQuiz({
    onBack: () => navigateTo('landing'),
  });
  quizControllers.fingering = createFingeringQuiz();

  const btnTransposition = document.getElementById('btn-launch-transposition');
  btnTransposition?.addEventListener('click', () => {
    unlockAudio();
    navigateTo('transposition');
  });

  showView('landing');
}

init();
