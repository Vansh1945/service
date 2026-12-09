import React, { useId } from 'react';
import FormFieldWrapper from './FormFieldWrapper';

/**
 * Accessible radio group field supporting horizontal or vertical layout.
 */
const RadioField = ({
  label,
  name,
  value,
  onChange,
  options = [],
  direction = 'vertical', // 'vertical' | 'horizontal'
  required = false,
  disabled = false,
  error,
  helperText,
  className = '',
  id,
}) => {
  const autoId = useId();
  const groupName = name || id || autoId;

  return (
    <FormFieldWrapper
      label={label}
      htmlFor={groupName}
      required={required}
      error={error}
      helperText={helperText}
      className={className}
    >
      <div
        role="radiogroup"
        aria-label={label}
        className={`flex ${direction === 'horizontal' ? 'flex-wrap gap-4' : 'flex-col gap-2'}`}
      >
        {options.map((opt, idx) => {
          const optValue = typeof opt === 'object' ? opt.value : opt;
          const optLabel = typeof opt === 'object' ? opt.label : opt;
          const optDisabled = disabled || (typeof opt === 'object' ? opt.disabled : false);
          const optId = `${groupName}-${idx}`;

          return (
            <label
              key={optValue ?? idx}
              htmlFor={optId}
              className={`inline-flex items-center gap-2 text-sm text-secondary ${
                optDisabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
              }`}
            >
              <input
                id={optId}
                type="radio"
                name={groupName}
                value={optValue}
                checked={value === optValue}
                onChange={onChange}
                disabled={optDisabled}
                className="h-4 w-4 border-neutral-300 text-primary focus:ring-primary/30"
              />
              <span>{optLabel}</span>
            </label>
          );
        })}
      </div>
    </FormFieldWrapper>
  );
};

export default RadioField;
