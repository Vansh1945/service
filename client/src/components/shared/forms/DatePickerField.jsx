import React, { forwardRef } from 'react';
import { Calendar } from 'lucide-react';
import InputField from './InputField';

/**
 * Date input field using native date input with consistent styling and min/max constraints.
 */
const DatePickerField = forwardRef(({ prefixIcon = Calendar, ...props }, ref) => (
  <InputField ref={ref} type="date" prefixIcon={prefixIcon} {...props} />
));

DatePickerField.displayName = 'DatePickerField';

export default DatePickerField;
