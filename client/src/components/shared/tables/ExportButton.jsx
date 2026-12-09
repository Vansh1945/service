import React from 'react';
import { Download } from 'lucide-react';
import Button from '../../ui/Button';

/**
 * Standardized export trigger button for tables and reports.
 */
const ExportButton = ({
  onClick,
  label = 'Export',
  isLoading = false,
  disabled = false,
  variant = 'outline',
  size = 'sm',
  className = '',
  ...props
}) => {
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      isLoading={isLoading}
      disabled={disabled}
      leftIcon={<Download className="w-3.5 h-3.5" />}
      onClick={onClick}
      className={className}
      {...props}
    >
      {label}
    </Button>
  );
};

export default ExportButton;
