import React, { useState } from 'react';
import { Palette, Eye, RotateCcw, Save, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { THEME_CSS_VAR_MAP, getContrastRatio, applyThemeSettings, normalizeHex, resolveThemeTokens } from '../../../../../utils/themeManager';

const TOKEN_LABELS = {
  primary: 'Primary Color',
  primaryForeground: 'Primary Foreground',
  secondary: 'Secondary Color',
  secondaryForeground: 'Secondary Foreground',
  accent: 'Accent Color',
  background: 'Background',
  surface: 'Surface',
  card: 'Card Background',
  text: 'Primary Text',
  textSecondary: 'Secondary Text',
  mutedText: 'Muted Text',
  border: 'Border',
  input: 'Input Background',
  focusRing: 'Focus Ring',
  hover: 'Hover Surface',
  active: 'Active Surface',
  selected: 'Selected Background',
  sidebarBackground: 'Sidebar Background',
  sidebarForeground: 'Sidebar Text',
  navbarBackground: 'Navbar Background',
  success: 'Success Status',
  warning: 'Warning Status',
  error: 'Error Status',
  info: 'Info Status',
};

const DEFAULT_FALLBACKS = {
  light: {
    primary: '#0D9488',
    primaryForeground: '#FFFFFF',
    secondary: '#374151',
    secondaryForeground: '#FFFFFF',
    accent: '#F97316',
    background: '#FFFFFF',
    surface: '#FFFFFF',
    card: '#FFFFFF',
    text: '#111827',
    textSecondary: '#4B5563',
    mutedText: '#6B7280',
    border: '#E5E7EB',
    input: '#FFFFFF',
    focusRing: '#0D9488',
    hover: '#F3F4F6',
    active: '#E5E7EB',
    selected: '#CCFBF1',
    sidebarBackground: '#FFFFFF',
    sidebarForeground: '#111827',
    navbarBackground: '#FFFFFF',
    success: '#10B981',
    warning: '#F59E0B',
    error: '#EF4444',
    info: '#3B82F6',
  },
  dark: {
    primary: '#0D9488',
    primaryForeground: '#FFFFFF',
    secondary: '#E2E8F0',
    secondaryForeground: '#0F172A',
    accent: '#F97316',
    background: '#0F172A',
    surface: '#1E293B',
    card: '#1E293B',
    text: '#F8FAFC',
    textSecondary: '#CBD5E1',
    mutedText: '#94A3B8',
    border: '#334155',
    input: '#0F172A',
    focusRing: '#0D9488',
    hover: '#334155',
    active: '#475569',
    selected: '#134E4A',
    sidebarBackground: '#0F172A',
    sidebarForeground: '#F8FAFC',
    navbarBackground: '#0F172A',
    success: '#10B981',
    warning: '#F59E0B',
    error: '#EF4444',
    info: '#3B82F6',
  },
};

const ThemeTab = ({ themeSettings = {}, onChange, onSave, onReset, saving, hasUnsavedChanges }) => {
  const [mode, setMode] = useState('light');
  const [targetScope, setTargetScope] = useState('global'); // 'global' | 'admin' | 'web' | 'customer' | 'provider'
  const [previewActive, setPreviewActive] = useState(false);

  const currentTokens =
    targetScope === 'global'
      ? themeSettings?.[mode] || {}
      : themeSettings?.targetOverrides?.[targetScope]?.[mode] || {};
  const defaults = DEFAULT_FALLBACKS[mode];

  const resolvedPreview = resolveThemeTokens(themeSettings, mode, targetScope === 'global' ? 'web' : targetScope);
  const pHex = normalizeHex(resolvedPreview.primary) || defaults.primary;
  const pFgHex = normalizeHex(resolvedPreview.primaryForeground) || defaults.primaryForeground;
  const bgHex = normalizeHex(resolvedPreview.background) || defaults.background;
  const cardHex = normalizeHex(resolvedPreview.card) || defaults.card;
  const textHex = normalizeHex(resolvedPreview.text) || defaults.text;
  const accentHex = normalizeHex(resolvedPreview.accent) || defaults.accent;

  const primaryContrast = getContrastRatio(pHex, pFgHex);
  const textContrast = getContrastRatio(textHex, bgHex);

  const handleTokenChange = (key, val) => {
    let next;
    if (targetScope === 'global') {
      next = {
        ...themeSettings,
        [mode]: {
          ...(themeSettings?.[mode] || {}),
          [key]: val,
        },
      };
    } else {
      next = {
        ...themeSettings,
        targetOverrides: {
          ...(themeSettings?.targetOverrides || {}),
          [targetScope]: {
            ...(themeSettings?.targetOverrides?.[targetScope] || {}),
            [mode]: {
              ...(themeSettings?.targetOverrides?.[targetScope]?.[mode] || {}),
              [key]: val,
            },
          },
        },
      };
    }
    onChange(next);
    if (previewActive) {
      applyThemeSettings(next, mode, targetScope === 'global' ? 'web' : targetScope);
    }
  };

  const handleResetTargetOverrides = () => {
    if (targetScope === 'global') return;
    const next = {
      ...themeSettings,
      targetOverrides: {
        ...(themeSettings?.targetOverrides || {}),
        [targetScope]: { light: {}, dark: {} },
      },
    };
    onChange(next);
    if (previewActive) {
      applyThemeSettings(next, mode, targetScope);
    }
  };

  const handleTogglePreview = () => {
    if (!previewActive) {
      applyThemeSettings(themeSettings, mode, targetScope === 'global' ? 'web' : targetScope);
      setPreviewActive(true);
    } else {
      applyThemeSettings(themeSettings);
      setPreviewActive(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <h3 className="text-base font-bold text-neutral-900 font-poppins flex items-center gap-2">
            <Palette className="w-5 h-5 text-primary" /> Appearance &amp; Dynamic Theme Manager
          </h3>
          <p className="text-xs text-text-muted mt-1">
            Configure global Light &amp; Dark semantic CSS variables or optional per-panel overrides while preserving user theme preference.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasUnsavedChanges && (
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-warning-light text-warning">
              Unsaved Changes
            </span>
          )}
          <select
            value={targetScope}
            onChange={(e) => {
              const nextScope = e.target.value;
              setTargetScope(nextScope);
              if (previewActive) applyThemeSettings(themeSettings, mode, nextScope === 'global' ? 'web' : nextScope);
            }}
            className="px-3 py-1.5 rounded-xl border border-border bg-surface text-xs font-semibold"
          >
            <option value="global">Global Default (All Panels)</option>
            <option value="admin">Override: Admin Panel</option>
            <option value="web">Override: Public Website</option>
            <option value="customer">Override: Customer Web &amp; App</option>
            <option value="provider">Override: Provider Web &amp; App</option>
          </select>

          <div className="inline-flex rounded-xl border border-border bg-surface-muted p-1">
            {['light', 'dark'].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  if (previewActive) applyThemeSettings(themeSettings, m, targetScope === 'global' ? 'web' : targetScope);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize transition-colors ${
                  mode === m ? 'bg-primary text-primary-foreground shadow-sm' : 'text-text-secondary hover:text-neutral-900'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleTogglePreview}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
              previewActive ? 'bg-accent text-accent-foreground border-accent' : 'border-border bg-surface text-neutral-800 hover:bg-surface-muted'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            {previewActive ? 'Previewing Live' : 'Preview Locally'}
          </button>
        </div>
      </div>

      {/* Live Component Preview Sandbox */}
      <div
        className="rounded-2xl border p-5 space-y-4 transition-colors"
        style={{ backgroundColor: bgHex, borderColor: normalizeHex(resolvedPreview.border) || defaults.border, color: textHex }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-bold uppercase tracking-wider opacity-75">
            Representative UI Preview ({targetScope} • {mode})
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold text-white" style={{ backgroundColor: defaults.success }}>Completed</span>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold text-white" style={{ backgroundColor: defaults.warning }}>Pending</span>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold text-white" style={{ backgroundColor: defaults.error }}>Failed</span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl p-4 border space-y-3" style={{ backgroundColor: cardHex, borderColor: normalizeHex(resolvedPreview.border) || defaults.border }}>
            <div className="text-sm font-bold">Buttons &amp; Actions</div>
            <div className="flex flex-wrap gap-2">
              <span className="px-3 py-1.5 rounded-lg text-xs font-bold" style={{ backgroundColor: pHex, color: pFgHex }}>Primary CTA</span>
              <span className="px-3 py-1.5 rounded-lg text-xs font-bold text-white" style={{ backgroundColor: accentHex }}>Accent</span>
            </div>
          </div>

          <div className="rounded-xl p-4 border space-y-2" style={{ backgroundColor: cardHex, borderColor: normalizeHex(resolvedPreview.border) || defaults.border }}>
            <div className="text-sm font-bold">Form &amp; Table</div>
            <div className="px-3 py-1.5 rounded-lg border text-xs opacity-80" style={{ borderColor: normalizeHex(resolvedPreview.border) || defaults.border }}>
              Sample input field...
            </div>
            <div className="text-[11px] opacity-70">Row #1042 • Verified Booking</div>
          </div>

          <div className="rounded-xl p-4 border space-y-2" style={{ backgroundColor: cardHex, borderColor: normalizeHex(resolvedPreview.border) || defaults.border }}>
            <div className="text-sm font-bold">Mini Chart Preview</div>
            <div className="flex items-end gap-2 h-10 pt-1">
              {[40, 75, 55, 95, 65].map((h, i) => (
                <div key={i} className="flex-1 rounded-t" style={{ height: `${h}%`, backgroundColor: i === 3 ? accentHex : pHex }} />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Accessibility Contrast Status */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className={`rounded-xl border p-3 flex items-center justify-between text-xs ${primaryContrast >= 3 ? 'border-success/30 bg-success-light/40' : 'border-danger/30 bg-danger-light/40'}`}>
          <span className="font-medium text-neutral-800">Primary Button Contrast (min 3.0:1)</span>
          <span className="inline-flex items-center gap-1 font-bold">
            {primaryContrast >= 3 ? <CheckCircle2 className="w-4 h-4 text-success" /> : <AlertTriangle className="w-4 h-4 text-danger" />}
            {primaryContrast}:1
          </span>
        </div>
        <div className={`rounded-xl border p-3 flex items-center justify-between text-xs ${textContrast >= 4.5 ? 'border-success/30 bg-success-light/40' : 'border-warning/30 bg-warning-light/40'}`}>
          <span className="font-medium text-neutral-800">Body Text vs Background (WCAG AA 4.5:1)</span>
          <span className="inline-flex items-center gap-1 font-bold">
            {textContrast >= 4.5 ? <CheckCircle2 className="w-4 h-4 text-success" /> : <AlertTriangle className="w-4 h-4 text-warning" />}
            {textContrast}:1
          </span>
        </div>
      </div>

      {/* Color Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {Object.keys(TOKEN_LABELS).map((key) => {
          const val = currentTokens[key] || '';
          const displayHex = normalizeHex(val) || defaults[key];
          return (
            <div key={key} className="rounded-xl border border-border bg-surface-muted p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-neutral-800">{TOKEN_LABELS[key]}</label>
                <span className="text-[10px] font-mono text-text-muted">{THEME_CSS_VAR_MAP[key]}</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={displayHex}
                  onChange={(e) => handleTokenChange(key, e.target.value.toUpperCase())}
                  className="w-8 h-8 rounded-lg border border-border cursor-pointer bg-transparent p-0.5"
                />
                <input
                  type="text"
                  value={val}
                  placeholder={targetScope === 'global' ? `Default (${defaults[key]})` : 'Inherited'}
                  onChange={(e) => handleTokenChange(key, e.target.value)}
                  className="flex-1 px-2 py-1.5 rounded-lg border border-border bg-surface text-xs font-mono text-neutral-900"
                />
                {val && (
                  <button
                    type="button"
                    onClick={() => handleTokenChange(key, '')}
                    className="text-[10px] text-text-muted hover:text-danger px-1"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-border">
        {targetScope !== 'global' && (
          <button
            type="button"
            onClick={handleResetTargetOverrides}
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border text-xs font-semibold text-neutral-700 hover:bg-surface-muted"
          >
            <RotateCcw className="w-4 h-4" /> Reset {targetScope} Overrides
          </button>
        )}
        <button
          type="button"
          onClick={onReset}
          disabled={saving}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border text-xs font-semibold text-neutral-700 hover:bg-surface-muted"
        >
          <RotateCcw className="w-4 h-4" /> Restore Default Theme
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary-hover shadow-sm disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Publishing...' : 'Save & Publish Theme'}
        </button>
      </div>
    </div>
  );
};

export default ThemeTab;
