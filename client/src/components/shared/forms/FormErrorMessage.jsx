import React from 'react';
import { AlertCircle } from 'lucide-react';

/**
 * Standardized inline form error message with accessible role="alert".
 */
const FormErrorMessage = ({ error, id, className = '' }) => {
  if (!error) return null;

  return (
    <p
      id={id}
      role="alert"
      className={`flex items-center gap-1.5 text-xs font-medium text-danger mt-1 ${className}`}
    >
      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
      <span>{error}</span>
    </p>
  );
};

export default FormErrorMessage;
