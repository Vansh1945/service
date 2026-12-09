import React, { useId } from 'react';
import FormErrorMessage from './FormErrorMessage';

/**
 * Shared wrapper providing consistent label, required indicator, helperText, and error display.
 */
const FormFieldWrapper = ({
  label,
  htmlFor,
  required = false,
  error,
  helperText,
  className = '',
  labelClassName = '',
  children,
}) => {
  const generatedId = useId();
  const fieldId = htmlFor || generatedId;
  const errorId = `${fieldId}-error`;
  const helperId = `${fieldId}-helper`;

  return (
    <div className={`w-full space-y-1.5 ${className}`}>
      {label && (
        <label
          htmlFor={fieldId}
          className={`block text-[13px] font-medium text-neutral-700 ${labelClassName}`}
        >
          {label}
          {required && (
            <span className="text-danger ml-0.5" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      {typeof children === 'function'
        ? children({ fieldId, errorId, helperId })
        : children}
      {error ? (
        <FormErrorMessage error={error} id={errorId} />
      ) : helperText ? (
        <p id={helperId} className="text-xs text-neutral-500">
          {helperText}
        </p>
      ) : null}
    </div>
  );
};

export default FormFieldWrapper;
