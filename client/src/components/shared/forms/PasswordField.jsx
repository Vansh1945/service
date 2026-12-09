import React, { forwardRef, useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import InputField from './InputField';

/**
 * Password input field with show/hide visibility toggle.
 */
const PasswordField = forwardRef(({ prefixIcon = Lock, ...props }, ref) => {
  const [visible, setVisible] = useState(false);

  const toggleButton = (
    <button
      type="button"
      onClick={() => setVisible((v) => !v)}
      tabIndex={-1}
      aria-label={visible ? 'Hide password' : 'Show password'}
      className="text-neutral-400 hover:text-secondary focus:outline-none p-0.5 rounded"
    >
      {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
    </button>
  );

  return (
    <InputField
      ref={ref}
      type={visible ? 'text' : 'password'}
      prefixIcon={prefixIcon}
      suffixIcon={toggleButton}
      {...props}
    />
  );
});

PasswordField.displayName = 'PasswordField';

export default PasswordField;
