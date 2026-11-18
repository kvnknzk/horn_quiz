/**
 * 2-stage Light / Dark theme controller for horn_quiz.
 * Defaults to OS color-scheme preference until the user toggles explicitly.
 */

export const THEME_STORAGE_KEY = 'horn_quiz_theme';

export const THEME_COLORS = {
  light: '#FAF7F0',
  dark: '#171511',
};

function readStoredTheme() {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') {
      return stored;
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
  return null;
}

function writeStoredTheme(theme) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

function getSystemTheme() {
  try {
    if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch {
    // Ignore matchMedia errors
  }
  return 'light';
}

export function getTheme() {
  const current = document.documentElement.dataset.theme;
  if (current === 'light' || current === 'dark') {
    return current;
  }
  return readStoredTheme() ?? getSystemTheme();
}

function updateMetaTags(theme) {
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute('content', THEME_COLORS[theme] ?? THEME_COLORS.light);
  }
}

function syncToggleButton(btn, theme) {
  if (!btn) return;
  const isDark = theme === 'dark';
  btn.classList.toggle('is-dark', isDark);
  btn.setAttribute('aria-pressed', String(isDark));
  btn.setAttribute(
    'aria-label',
    isDark ? 'Switch to light mode' : 'Switch to dark mode'
  );
  btn.setAttribute(
    'title',
    isDark ? 'Switch to light mode' : 'Switch to dark mode'
  );
}

export function applyTheme(theme, { persist = false, toggleButton = null } = {}) {
  const resolved = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = resolved;
  updateMetaTags(resolved);
  if (persist) {
    writeStoredTheme(resolved);
  }
  syncToggleButton(toggleButton, resolved);
  return resolved;
}

export function toggleTheme(toggleButton = null) {
  const nextTheme = getTheme() === 'dark' ? 'light' : 'dark';
  return applyTheme(nextTheme, { persist: true, toggleButton });
}

export function initTheme({ toggleButton = null } = {}) {
  const initialTheme = readStoredTheme() ?? getSystemTheme();
  applyTheme(initialTheme, { persist: false, toggleButton });

  if (toggleButton) {
    toggleButton.addEventListener('click', () => {
      toggleTheme(toggleButton);
    });
  }

  try {
    const mediaQuery = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (mediaQuery?.addEventListener) {
      mediaQuery.addEventListener('change', (event) => {
        if (readStoredTheme() !== null) return;
        applyTheme(event.matches ? 'dark' : 'light', {
          persist: false,
          toggleButton,
        });
      });
    }
  } catch {
    // Ignore matchMedia listener errors
  }

  return initialTheme;
}
