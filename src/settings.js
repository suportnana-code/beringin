import LANG from './lang.json';

const KEY = 'beringin.settings.v1';
const PKEY = 'beringin.progress.v1';
const defaults = { music: 0.6, sfx: 0.8, sens: 1, vrMove: 'smooth', vignette: true, lang: 'en' };

export const settings = { ...defaults, ...safeParse(localStorage.getItem(KEY)) };
export const progress = { found: [], ...safeParse(localStorage.getItem(PKEY)) };

function safeParse(s) { try { return JSON.parse(s) || {}; } catch { return {}; } }
export function saveSettings() { localStorage.setItem(KEY, JSON.stringify(settings)); }
export function saveProgress() { localStorage.setItem(PKEY, JSON.stringify(progress)); }

export function t(key, vars = {}) {
  let s = (LANG[settings.lang] && LANG[settings.lang][key]) ?? LANG.en[key] ?? key;
  for (const k in vars) s = s.replace(`{${k}}`, vars[k]);
  return s;
}
export function applyLang() {
  document.documentElement.lang = settings.lang;
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
}
