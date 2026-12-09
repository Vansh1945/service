import React from 'react';

/**
 * Accessible square icon-only button with consistent variants and sizes.
 */
const IconButton = ({
  icon: Icon,
  children,
  variant = 'ghost', // 'ghost' | 'outline' | 'primary' | 'danger' | 'secondary'
  size = 'md', // 'sm' | 'md' | 'lg'
  ariaLabel,
  title,
  disabled = false,
  className = '',
  type = 'button',
  ...props
}) => {
  const variants = {
    ghost: 'text-neutral-500 hover:text-secondary hover:bg-neutral-100 focus:ring-neutral-300',
    outline: 'border border-neutral-200 bg-white text-secondary hover:bg-neutral-50 focus:ring-neutral-300',
    primary: 'bg-primary text-white hover:bg-primary/90 focus:ring-primary',
    secondary: 'bg-secondary text-white hover:bg-secondary/90 focus:ring-secondary',
    danger: 'text-danger hover:bg-danger/10 focus:ring-danger',
  };

  const sizes = {
    sm: 'h-7 w-7 rounded-lg',
    md: 'h-9 w-9 rounded-lg',
    lg: 'h-10 w-10 rounded-xl',
  };

  return (
    <button
      type={type}
      disabled={disabled}
      aria-label={ariaLabel || title}
      title={title || ariaLabel}
      className={`inline-flex items-center justify-center transition-colors focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:opacity-40 disabled:pointer-events-none ${
        variants[variant] || variants.ghost
      } ${sizes[size] || sizes.md} ${className}`}
      {...props}
    >
      {Icon ? <Icon className={size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4'} /> : children}
    </button>
  );
};

export default IconButton;
