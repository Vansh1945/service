import React, { forwardRef } from 'react';
import InputField from './InputField';

/**
 * Numeric input field supporting min, max, step, and decimal values.
 */
const NumberField = forwardRef(({ min, max, step = 'any', ...props }, ref) => (
  <InputField ref={ref} type="number" min={min} max={max} step={step} {...props} />
));

NumberField.displayName = 'NumberField';

export default NumberField;
