import React, { forwardRef } from 'react';
import { Mail } from 'lucide-react';
import InputField from './InputField';

/**
 * Email input field with Mail prefix icon.
 */
const EmailField = forwardRef(({ prefixIcon = Mail, placeholder = 'email@example.com', ...props }, ref) => (
  <InputField ref={ref} type="email" prefixIcon={prefixIcon} placeholder={placeholder} {...props} />
));

EmailField.displayName = 'EmailField';

export default EmailField;
