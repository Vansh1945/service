import React from 'react';
import DatePickerField from './DatePickerField';
import FormFieldWrapper from './FormFieldWrapper';

/**
 * Dual-input date range picker (`startDate` and `endDate`).
 */
const DateRangePicker = ({
  label,
  startDate = '',
  endDate = '',
  onStartDateChange,
  onEndDateChange,
  onChange,
  startLabel = 'From',
  endLabel = 'To',
  disabled = false,
  required = false,
  error,
  helperText,
  className = '',
}) => {
  const handleStart = (e) => {
    const val = e.target.value;
    if (onStartDateChange) onStartDateChange(val);
    if (onChange) onChange({ startDate: val, endDate });
  };

  const handleEnd = (e) => {
    const val = e.target.value;
    if (onEndDateChange) onEndDateChange(val);
    if (onChange) onChange({ startDate, endDate: val });
  };

  return (
    <FormFieldWrapper
      label={label}
      required={required}
      error={error}
      helperText={helperText}
      className={className}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <DatePickerField
          aria-label={startLabel}
          placeholder={startLabel}
          value={startDate}
          max={endDate || undefined}
          onChange={handleStart}
          disabled={disabled}
        />
        <DatePickerField
          aria-label={endLabel}
          placeholder={endLabel}
          value={endDate}
          min={startDate || undefined}
          onChange={handleEnd}
          disabled={disabled}
        />
      </div>
    </FormFieldWrapper>
  );
};

export default DateRangePicker;
