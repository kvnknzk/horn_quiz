/**
 * View router & shared application state for horn_quiz.
 */

import { unlockAudio } from './audio.js';
import { QUIZ_MODES, createQuizController } from './quiz.js';
import { initTheme } from './theme.js';

const views = {
  landing: document.getElementById('view-landing'),
  quiz: document.getElementById('view-quiz'),
};

let quizController = null;

function showView(name) {
  for (const [key, el] of Object.entries(views)) {
    const active = key === name;
    el.hidden = !active;
    el.classList.toggle('is-active', active);
  }
}

function navigateTo(route) {
  quizController?.leave();

  if (route in QUIZ_MODES) {
    showView('quiz');
    quizController.enter(route);
    return;
  }

  showView('landing');
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  const register = () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
      // Ignore registration errors in unsupported/restricted contexts
    });
  };

  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register, { once: true });
  }
}

function init() {
  initTheme({
    toggleButton: document.getElementById('btn-theme-toggle'),
  });

  quizController = createQuizController({
    onBack: () => navigateTo('landing'),
  });

  const launcherButtons = document.querySelectorAll('#view-landing .quiz-card[data-quiz]');
  for (const btn of launcherButtons) {
    btn.addEventListener('click', () => {
      unlockAudio();
      navigateTo(btn.dataset.quiz);
    });
  }

  showView('landing');
  registerServiceWorker();
}

init();
