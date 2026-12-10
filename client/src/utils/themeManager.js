/**
 * Centralized Theme Management Service
 * Resolves: index.css defaults -> published global light/dark theme -> target-specific override (admin/web/customer/provider)
 * Preserves user's light/dark/system preference, font sizes, spacing, and layout.
 */

export const THEME_CSS_VAR_MAP = {
  primary: '--color-primary',
  primaryDark: '--color-primary-dark',
  primaryHover: '--color-primary-hover',
  primaryForeground: '--color-primary-foreground',
  secondary: '--color-secondary',
  secondaryForeground: '--color-secondary-foreground',
  accent: '--color-accent',
  accentDark: '--color-accent-dark',
  accentForeground: '--color-accent-foreground',
  background: '--color-background',
  surface: '--color-surface',
  surfaceMuted: '--color-surface-muted',
  card: '--color-card',
  text: '--color-text',
  textSecondary: '--color-text-secondary',
  textMuted: '--color-text-muted',
  mutedText: '--color-text-muted',
  border: '--color-border',
  borderStrong: '--color-border-strong',
  input: '--color-input',
  focusRing: '--color-focus-ring',
  hover: '--color-hover',
  active: '--color-active',
  selected: '--color-selected',
  sidebarBackground: '--color-sidebar-bg',
  sidebarForeground: '--color-sidebar-fg',
  navbarBackground: '--color-navbar-bg',
  success: '--color-success',
  warning: '--color-warning',
  error: '--color-danger',
  info: '--color-info',
};

const HEX_RE = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;

export const normalizeHex = (val) => {
  if (!val || typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (!HEX_RE.test(trimmed)) return null;
  if (trimmed.length === 4) {
    return (
      '#' +
      trimmed[1] + trimmed[1] +
      trimmed[2] + trimmed[2] +
      trimmed[3] + trimmed[3]
    ).toUpperCase();
  }
  return trimmed.toUpperCase();
};

const hexToRgb = (hex) => {
  const norm = normalizeHex(hex);
  if (!norm) return null;
  const num = parseInt(norm.slice(1), 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
};

const luminance = ({ r, g, b }) => {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};

export const getContrastRatio = (hexA, hexB) => {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) return null;
  const lA = luminance(a);
  const lB = luminance(b);
  return Number(((Math.max(lA, lB) + 0.05) / (Math.min(lA, lB) + 0.05)).toFixed(2));
};

export const isDarkModeActive = () => {
  if (typeof document === 'undefined') return false;
  if (document.documentElement.classList.contains('dark')) return true;
  if (document.documentElement.dataset.theme === 'dark') return true;
  return false;
};

let _lastThemeSettings = null;
let _lastThemeTarget = 'web';
let _themeObserver = null;

/**
 * Resolve merged theme tokens for (mode, target) combining global tokens + optional targetOverrides.
 */
export const resolveThemeTokens = (themeSettings = {}, mode = 'light', target = 'web') => {
  const globalTokens = themeSettings?.[mode] || {};
  const targetTokens = themeSettings?.targetOverrides?.[target]?.[mode] || {};
  const merged = { ...globalTokens };
  Object.entries(targetTokens).forEach(([k, v]) => {
    if (v && normalizeHex(v)) {
      merged[k] = v;
    }
  });
  return merged;
};

/**
 * Apply theme token overrides for the active mode (light or dark) and target (admin/web/customer/provider).
 * Empty token values remove the inline override so index.css defaults take effect.
 */
export const applyThemeSettings = (themeSettings, forceMode = null, target = null) => {
  if (typeof document === 'undefined') return;
  _lastThemeSettings = themeSettings || null;
  if (target) _lastThemeTarget = target;

  const mode = forceMode || (isDarkModeActive() ? 'dark' : 'light');
  const tokens = resolveThemeTokens(themeSettings || {}, mode, _lastThemeTarget);
  const rootStyle = document.documentElement.style;

  Object.entries(THEME_CSS_VAR_MAP).forEach(([tokenKey, cssVar]) => {
    const rawVal = tokens[tokenKey];
    const norm = normalizeHex(rawVal);
    if (norm) {
      rootStyle.setProperty(cssVar, norm);
    } else {
      rootStyle.removeProperty(cssVar);
    }
  });
};

export const resetThemeOverrides = () => {
  if (typeof document === 'undefined') return;
  _lastThemeSettings = null;
  const rootStyle = document.documentElement.style;
  Object.values(THEME_CSS_VAR_MAP).forEach((cssVar) => {
    rootStyle.removeProperty(cssVar);
  });
};

export const initThemePreferenceObserver = () => {
  if (typeof document === 'undefined' || _themeObserver) return;
  _themeObserver = new MutationObserver(() => {
    if (_lastThemeSettings) {
      applyThemeSettings(_lastThemeSettings, null, _lastThemeTarget);
    }
  });
  _themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'data-theme'],
  });
};
