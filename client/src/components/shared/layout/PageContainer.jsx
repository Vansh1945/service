import React from 'react';

/**
 * Consistent outer container for Admin pages with standard spacing and max width.
 */
const PageContainer = ({ children, maxWidth = 'max-w-[1600px]', className = '' }) => {
  return (
    <div className={`w-full ${maxWidth} mx-auto space-y-5 ${className}`}>
      {children}
    </div>
  );
};

export default PageContainer;
