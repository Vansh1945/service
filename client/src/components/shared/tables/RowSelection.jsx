import React from 'react';

/**
 * Checkbox cell for selecting individual rows or all rows in a DataTable.
 */
export const RowSelectionCheckbox = ({
  checked = false,
  indeterminate = false,
  onChange,
  ariaLabel = 'Select row',
}) => {
  return (
    <input
      type="checkbox"
      checked={checked}
      ref={(el) => {
        if (el) el.indeterminate = Boolean(indeterminate);
      }}
      onChange={onChange}
      onClick={(e) => e.stopPropagation()}
      aria-label={ariaLabel}
      className="h-4 w-4 rounded border-neutral-300 text-primary focus:ring-primary/30 cursor-pointer"
    />
  );
};

export default RowSelectionCheckbox;
