import React, { useId } from 'react';
import FormErrorMessage from './FormErrorMessage';

/**
 * Accessible toggle switch component supporting both standalone and card layouts.
 */
const ToggleSwitch = ({
  label,
  description,
  helperText,
  checked = false,
  onChange,
  disabled = false,
  error,
  variant = 'card', // 'card' | 'inline'
  className = '',
  id,
}) => {
  const autoId = useId();
  const fieldId = id || autoId;
  const subText = description || helperText;

  const handleToggle = () => {
    if (disabled || !onChange) return;
    onChange(!checked);
  };

  const buttonEl = (
    <button
      id={fieldId}
      type="button"
      role="switch"
      aria-checked={Boolean(checked)}
      aria-disabled={disabled}
      disabled={disabled}
      onClick={handleToggle}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed ${
        checked ? 'bg-primary' : 'bg-neutral-300'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );

  if (variant === 'inline') {
    return (
      <div className={`space-y-1 ${className}`}>
        <div className="inline-flex items-center gap-3">
          {buttonEl}
          {(label || subText) && (
            <label htmlFor={fieldId} className="cursor-pointer select-none">
              {label && <span className="text-sm font-medium text-secondary">{label}</span>}
              {subText && <span className="block text-xs text-neutral-500">{subText}</span>}
            </label>
          )}
        </div>
        <FormErrorMessage error={error} />
      </div>
    );
  }

  return (
    <div className={`space-y-1 ${className}`}>
      <div className="flex items-center justify-between p-3.5 bg-neutral-50/70 border border-neutral-200 rounded-xl hover:bg-neutral-50 transition-colors">
        <label htmlFor={fieldId} className="space-y-0.5 pr-4 cursor-pointer select-none">
          {label && <span className="block text-sm font-semibold text-secondary">{label}</span>}
          {subText && <span className="block text-xs text-neutral-500">{subText}</span>}
        </label>
        {buttonEl}
      </div>
      <FormErrorMessage error={error} />
    </div>
  );
};

export default ToggleSwitch;
