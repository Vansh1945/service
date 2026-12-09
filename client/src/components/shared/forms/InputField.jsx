import React, { forwardRef, useId } from 'react';
import FormFieldWrapper from './FormFieldWrapper';

const BASE_INPUT_CLASSES =
  'w-full h-10 bg-surface border border-neutral-200 rounded-lg text-sm text-secondary placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary disabled:bg-neutral-50 disabled:text-neutral-400 disabled:cursor-not-allowed read-only:bg-neutral-50 read-only:text-neutral-600 transition-colors';

/**
 * Reusable text input field with prefix/suffix icon support, label, helper text, and validation error.
 */
const InputField = forwardRef(
  (
    {
      label,
      name,
      type = 'text',
      value,
      onChange,
      onBlur,
      placeholder = '',
      required = false,
      disabled = false,
      readOnly = false,
      error,
      helperText,
      prefixIcon: PrefixIcon,
      suffixIcon: SuffixIcon,
      leftIcon: LeftIcon,
      rightIcon: RightIcon,
      className = '',
      inputClassName = '',
      id,
      ...props
    },
    ref
  ) => {
    const autoId = useId();
    const fieldId = id || name || autoId;
    const ResolvedPrefix = PrefixIcon || LeftIcon;
    const ResolvedSuffix = SuffixIcon || RightIcon;

    const renderIcon = (IconOrNode) => {
      if (!IconOrNode) return null;
      if (React.isValidElement(IconOrNode)) return IconOrNode;
      const IconComp = IconOrNode;
      return <IconComp className="w-4 h-4" />;
    };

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
            {ResolvedPrefix && (
              <div className="absolute left-3 text-neutral-400 pointer-events-none flex items-center">
                {renderIcon(ResolvedPrefix)}
              </div>
            )}
            <input
              ref={ref}
              id={fieldId}
              name={name}
              type={type}
              value={value}
              onChange={onChange}
              onBlur={onBlur}
              placeholder={placeholder}
              required={required}
              disabled={disabled}
              readOnly={readOnly}
              aria-invalid={!!error}
              aria-describedby={error ? errorId : helperText ? helperId : undefined}
              className={`${BASE_INPUT_CLASSES} ${ResolvedPrefix ? 'pl-9' : 'px-3'} ${
                ResolvedSuffix ? 'pr-9' : 'px-3'
              } ${
                error
                  ? 'border-danger focus:ring-danger/20 focus:border-danger'
                  : ''
              } ${inputClassName}`}
              {...props}
            />
            {ResolvedSuffix && (
              <div className="absolute right-3 text-neutral-400 flex items-center">
                {renderIcon(ResolvedSuffix)}
              </div>
            )}
          </div>
        )}
      </FormFieldWrapper>
    );
  }
);

InputField.displayName = 'InputField';

export default InputField;
