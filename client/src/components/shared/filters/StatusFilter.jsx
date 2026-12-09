import React from 'react';
import FilterDropdown from './FilterDropdown';

/**
 * Specialized status dropdown filter with a default "All Statuses" option.
 */
const StatusFilter = ({
  label = 'Status',
  value = 'all',
  onChange,
  options = [],
  includeAllOption = true,
  allLabel = 'All Statuses',
  allValue = 'all',
  className = '',
  ...props
}) => {
  const finalOptions = includeAllOption
    ? [{ value: allValue, label: allLabel }, ...options]
    : options;

  return (
    <FilterDropdown
      label={label}
      value={value}
      onChange={onChange}
      options={finalOptions}
      placeholder=""
      className={className}
      {...props}
    />
  );
};

export default StatusFilter;
