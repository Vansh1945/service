import React, { forwardRef, useId } from 'react';
import { ChevronDown } from 'lucide-react';
import FormFieldWrapper from './FormFieldWrapper';

/**
 * Reusable native select field supporting `options` array ({ value, label, disabled }) or `children`.
 */
const SelectField = forwardRef(
  (
    {
      label,
      name,
      value,
      onChange,
      onBlur,
      options = [],
      placeholder,
      required = false,
      disabled = false,
      error,
      helperText,
      prefixIcon: PrefixIcon,
      className = '',
      selectClassName = '',
      children,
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
          <div className="relative flex items-center">
            {PrefixIcon && (
              <div className="absolute left-3 text-neutral-400 pointer-events-none">
                <PrefixIcon className="w-4 h-4" />
              </div>
            )}
            <select
              ref={ref}
              id={fieldId}
              name={name}
              value={value}
              onChange={onChange}
              onBlur={onBlur}
              required={required}
              disabled={disabled}
              aria-invalid={!!error}
              aria-describedby={error ? errorId : helperText ? helperId : undefined}
              className={`w-full h-10 appearance-none ${
                PrefixIcon ? 'pl-9' : 'pl-3'
              } pr-9 bg-surface border border-neutral-200 rounded-lg text-sm text-secondary focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary disabled:bg-neutral-50 disabled:text-neutral-400 disabled:cursor-not-allowed transition-colors cursor-pointer ${
                error ? 'border-danger focus:ring-danger/20 focus:border-danger' : ''
              } ${selectClassName}`}
              {...props}
            >
              {placeholder && (
                <option value="" disabled={required}>
                  {placeholder}
                </option>
              )}
              {children
                ? children
                : options.map((opt, idx) => {
                    const optValue = typeof opt === 'object' ? opt.value : opt;
                    const optLabel = typeof opt === 'object' ? opt.label : opt;
                    const optDisabled = typeof opt === 'object' ? opt.disabled : false;
                    return (
                      <option key={optValue ?? idx} value={optValue} disabled={optDisabled}>
                        {optLabel}
                      </option>
                    );
                  })}
            </select>
            <ChevronDown className="absolute right-3 w-4 h-4 text-neutral-400 pointer-events-none" />
          </div>
        )}
      </FormFieldWrapper>
    );
  }
);

SelectField.displayName = 'SelectField';

export default SelectField;
