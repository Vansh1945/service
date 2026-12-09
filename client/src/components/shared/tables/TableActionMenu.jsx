import React, { useState, useRef, useEffect } from 'react';
import { MoreVertical } from 'lucide-react';

/**
 * Accessible row-level action menu for tables, supporting hidden/disabled/danger items.
 */
const TableActionMenu = ({ actions = [], item, className = '' }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const containerRef = useRef(null);

  const visibleActions = actions.filter((action) =>
    typeof action.hidden === 'function' ? !action.hidden(item) : !action.hidden
  );

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  if (visibleActions.length === 0) return null;

  const handleToggle = (e) => {
    e.stopPropagation();
    if (!isOpen && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setOpenUpward(window.innerHeight - rect.bottom < 180);
    }
    setIsOpen((prev) => !prev);
  };

  return (
    <div className={`relative inline-block text-left ${className}`} ref={containerRef}>
      <button
        type="button"
        onClick={handleToggle}
        aria-label="Row actions"
        aria-expanded={isOpen}
        className="p-1.5 rounded-lg text-neutral-500 hover:text-secondary hover:bg-neutral-100 transition-colors focus:outline-none focus:ring-2 focus:ring-primary/20"
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {isOpen && (
        <div
          className={`absolute right-0 z-40 w-44 rounded-xl bg-surface p-1.5 shadow-lg border border-neutral-200/80 ${
            openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          {visibleActions.map((action, idx) => {
            const Icon = action.icon;
            const isDisabled =
              typeof action.disabled === 'function' ? action.disabled(item) : Boolean(action.disabled);

            return (
              <button
                key={action.key || idx}
                type="button"
                disabled={isDisabled}
                onClick={() => {
                  setIsOpen(false);
                  if (action.onClick) action.onClick(item);
                }}
                className={`w-full flex items-center gap-2 px-2.5 py-2 text-xs font-semibold rounded-lg transition-colors disabled:opacity-40 disabled:pointer-events-none ${
                  action.danger
                    ? 'text-danger hover:bg-danger/10'
                    : 'text-secondary hover:bg-neutral-50'
                }`}
              >
                {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
                <span className="truncate">{action.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default TableActionMenu;
