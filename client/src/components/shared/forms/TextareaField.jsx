import React, { forwardRef, useId } from 'react';
import FormFieldWrapper from './FormFieldWrapper';

/**
 * Reusable multiline textarea field with consistent validation and helper text.
 */
const TextareaField = forwardRef(
  (
    {
      label,
      name,
      value,
      onChange,
      onBlur,
      placeholder = '',
      rows = 4,
      required = false,
      disabled = false,
      readOnly = false,
      error,
      helperText,
      className = '',
      textareaClassName = '',
      id,
      ...props
    },
    ref
  ) => {
    const autoId = useId();
    const fieldId = id || name || autoId;

    return (
      <FormFieldWrapper
        label={label}
        htmlFor={fieldId}
        required={required}
        error={error}
        helperText={helperText}
        className={className}
      >
        {({ errorId, helperId }) => (
          <textarea
            ref={ref}
            id={fieldId}
            name={name}
            rows={rows}
            value={value}
            onChange={onChange}
            onBlur={onBlur}
            placeholder={placeholder}
            required={required}
            disabled={disabled}
            readOnly={readOnly}
            aria-invalid={!!error}
            aria-describedby={error ? errorId : helperText ? helperId : undefined}
            className={`w-full px-3 py-2.5 bg-surface border border-neutral-200 rounded-lg text-sm text-secondary placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary disabled:bg-neutral-50 disabled:text-neutral-400 disabled:cursor-not-allowed read-only:bg-neutral-50 transition-colors ${
              error ? 'border-danger focus:ring-danger/20 focus:border-danger' : ''
            } ${textareaClassName}`}
            {...props}
          />
        )}
      </FormFieldWrapper>
    );
  }
);

TextareaField.displayName = 'TextareaField';

export default TextareaField;
