import React, { forwardRef } from 'react';
import { Phone } from 'lucide-react';
import InputField from './InputField';

/**
 * Phone number input field with Phone prefix icon.
 */
const PhoneField = forwardRef(({ prefixIcon = Phone, placeholder = '+91 98765 43210', ...props }, ref) => (
  <InputField ref={ref} type="tel" prefixIcon={prefixIcon} placeholder={placeholder} {...props} />
));

PhoneField.displayName = 'PhoneField';

export default PhoneField;
