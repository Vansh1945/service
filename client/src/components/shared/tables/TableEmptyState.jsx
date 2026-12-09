import React from 'react';
import EmptyState from '../../ui/EmptyState';

/**
 * Standardized empty state for data tables.
 */
const TableEmptyState = ({
  title = 'No records found',
  message = 'Try adjusting your search or filter criteria.',
  action,
  icon,
  className = '',
}) => {
  return (
    <EmptyState
      title={title}
      message={message}
      action={action}
      icon={icon}
      className={`my-2 ${className}`}
    />
  );
};

export default TableEmptyState;
