import React, { forwardRef, useId } from 'react';
import FormErrorMessage from './FormErrorMessage';

/**
 * Accessible checkbox field with optional description and error message.
 */
const CheckboxField = forwardRef(
  (
    {
      label,
      name,
      checked = false,
      onChange,
      disabled = false,
      required = false,
      helperText,
      error,
      className = '',
      id,
      ...props
    },
    ref
  ) => {
    const autoId = useId();
    const fieldId = id || name || autoId;

    return (
      <div className={`space-y-1 ${className}`}>
        <label
          htmlFor={fieldId}
          className={`inline-flex items-start gap-2.5 ${
            disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
          }`}
        >
          <input
            ref={ref}
            id={fieldId}
            name={name}
            type="checkbox"
            checked={Boolean(checked)}
            onChange={onChange}
            disabled={disabled}
            required={required}
            aria-invalid={!!error}
            className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-primary focus:ring-primary/30 cursor-pointer disabled:cursor-not-allowed"
            {...props}
          />
          <span className="text-sm text-secondary select-none">
            <span className="font-medium">{label}</span>
            {required && <span className="text-danger ml-0.5">*</span>}
            {helperText && (
              <span className="block text-xs text-neutral-500 mt-0.5">{helperText}</span>
            )}
          </span>
        </label>
        <FormErrorMessage error={error} />
      </div>
    );
  }
);

CheckboxField.displayName = 'CheckboxField';

export default CheckboxField;
