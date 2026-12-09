import React from 'react';

/**
 * Horizontal scroll wrapper for responsive data tables on mobile and tablet viewports.
 */
const ResponsiveTable = ({ children, className = '' }) => {
  return (
    <div className={`w-full overflow-x-auto ${className}`}>
      {children}
    </div>
  );
};

export default ResponsiveTable;
