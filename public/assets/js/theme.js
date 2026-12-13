const STORAGE_KEY = 'sp_theme';
const ICONS = {
  light: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
  dark: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`
};
const TITLES = { light: 'Modo escuro', dark: 'Modo claro' };

function current() {
  return document.documentElement.getAttribute('data-theme') || 'light';
}

function apply(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(STORAGE_KEY, theme);

  document.querySelectorAll('.theme-toggle').forEach(btn => {
    btn.innerHTML = ICONS[theme] || ICONS.light;
    btn.title = TITLES[theme];
    btn.setAttribute('aria-label', TITLES[theme]);
  });
}

export function initTheme() {
  // Sincroniza o ícone com o tema que já foi aplicado pelo script inline no <head>
  apply(current());

  document.querySelectorAll('.theme-toggle').forEach(btn => {
    btn.addEventListener('click', () => apply(current() === 'dark' ? 'light' : 'dark'));
  });
}
