import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

/**
 * Accessible breadcrumb navigation trail.
 */
const Breadcrumb = ({ items = [], className = '' }) => {
  if (!items || items.length === 0) return null;

  return (
    <nav aria-label="Breadcrumb" className={`flex items-center gap-1.5 text-xs ${className}`}>
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <React.Fragment key={item.label || idx}>
            {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-neutral-300 shrink-0" />}
            {item.to && !isLast ? (
              <Link
                to={item.to}
                className="text-neutral-500 hover:text-primary font-medium transition-colors truncate"
              >
                {item.label}
              </Link>
            ) : (
              <span
                className={`truncate ${
                  isLast ? 'text-secondary font-semibold' : 'text-neutral-500 font-medium'
                }`}
                aria-current={isLast ? 'page' : undefined}
              >
                {item.label}
              </span>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
};

export default Breadcrumb;
