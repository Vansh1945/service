import React from 'react';

const Card = ({ children, className = '', header, footer, padding = true }) => {
  return (
    <div className={`bg-white border border-neutral-200/80 rounded-xl shadow-sm transition-shadow duration-200 hover:shadow-md ${className}`}>
      {header && <div className="px-5 py-3.5 border-b border-neutral-100 font-semibold text-neutral-900 text-sm">{header}</div>}
      <div className={padding ? 'p-4 sm:p-5' : ''}>{children}</div>
      {footer && <div className="px-5 py-3.5 border-t border-neutral-100 bg-neutral-50/50 rounded-b-xl">{footer}</div>}
    </div>
  );
};

export default Card;
