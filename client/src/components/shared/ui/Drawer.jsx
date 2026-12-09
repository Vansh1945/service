import React, { useEffect } from 'react';
import { X } from 'lucide-react';

/**
 * Accessible slide-over Drawer component for detail inspection and side forms.
 */
const Drawer = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  position = 'right', // 'right' | 'left'
  size = 'md', // 'sm' | 'md' | 'lg' | 'xl'
  showClose = true,
  className = '',
}) => {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen && onClose) {
        onClose();
      }
    };
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      document.addEventListener('keydown', handleKeyDown);
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const sizes = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-xl',
    xl: 'max-w-2xl',
  };

  const posClass = position === 'left' ? 'left-0' : 'right-0';

  return (
    <div className="fixed inset-0 z-50 overflow-hidden" role="dialog" aria-modal="true">
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-[1px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className={`fixed inset-y-0 ${posClass} flex max-w-full`}>
        <div
          className={`w-screen ${sizes[size] || sizes.md} bg-white shadow-2xl border-l border-neutral-200 flex flex-col ${className}`}
        >
          {(title || showClose) && (
            <div className="px-6 py-4 border-b border-neutral-100 flex items-start justify-between gap-4 shrink-0">
              <div className="min-w-0">
                {title && (
                  <h3 className="text-base font-bold text-secondary truncate">{title}</h3>
                )}
                {subtitle && (
                  <p className="text-xs text-neutral-500 mt-0.5 truncate">{subtitle}</p>
                )}
              </div>
              {showClose && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close drawer"
                  className="p-1.5 rounded-lg text-neutral-400 hover:text-secondary hover:bg-neutral-100 transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-6">{children}</div>

          {footer && (
            <div className="px-6 py-4 border-t border-neutral-100 bg-neutral-50/60 shrink-0">
              {footer}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Drawer;
