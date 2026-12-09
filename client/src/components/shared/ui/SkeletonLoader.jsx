import React from 'react';

/**
 * Generic shimmer skeleton block for loading states.
 */
const SkeletonLoader = ({
  lines = 3,
  height = 'h-4',
  className = '',
  rounded = 'rounded-lg',
}) => {
  return (
    <div className={`space-y-2.5 ${className}`} aria-busy="true" aria-label="Loading">
      {Array.from({ length: lines }).map((_, idx) => (
        <div
          key={idx}
          className={`animate-shimmer ${height} ${rounded} ${
            idx === lines - 1 && lines > 1 ? 'w-3/4' : 'w-full'
          }`}
        />
      ))}
    </div>
  );
};

export default SkeletonLoader;
