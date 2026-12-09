import React from 'react';
import Error from '../../ui/Error';
import TableSkeleton from './TableSkeleton';
import TableEmptyState from './TableEmptyState';
import SortableTableHeader from './SortableTableHeader';
import TablePagination from './TablePagination';
import TableToolbar from './TableToolbar';
import TableActionMenu from './TableActionMenu';
import { RowSelectionCheckbox } from './RowSelection';

/**
 * Enterprise DataTable supporting:
 * - Configurable columns (header, accessor, render, sortKey, align, className, cellClassName)
 * - Server-side or client-side sorting
 * - Row selection (optional)
 * - Row actions via TableActionMenu
 * - Loading skeleton, Error retry, and EmptyState
 * - Integrated TableToolbar and TablePagination footer
 */
const DataTable = ({
  columns = [],
  data = [],
  rowKey = '_id',
  isLoading = false,
  isError = false,
  errorMessage,
  onRetry,
  emptyTitle = 'No records found',
  emptyMessage = 'There is no data available to display.',
  emptyAction,
  sortBy,
  sortOrder = 'asc',
  onSort,
  selectable = false,
  selectedKeys = [],
  onSelectionChange,
  rowActions,
  onRowClick,
  stickyHeader = true,
  pagination,
  toolbarProps,
  skeletonRows = 6,
  className = '',
}) => {
  const getRowId = (item, idx) =>
    typeof rowKey === 'function' ? rowKey(item, idx) : item?.[rowKey] ?? item?.id ?? idx;

  const selectedSet = new Set(selectedKeys);
  const allSelected =
    selectable &&
    data.length > 0 &&
    data.every((item, idx) => selectedSet.has(getRowId(item, idx)));
  const someSelected =
    selectable &&
    data.some((item, idx) => selectedSet.has(getRowId(item, idx))) &&
    !allSelected;

  const handleToggleAll = () => {
    if (!onSelectionChange) return;
    if (allSelected) {
      onSelectionChange([]);
    } else {
      onSelectionChange(data.map((item, idx) => getRowId(item, idx)));
    }
  };

  const handleToggleRow = (id) => {
    if (!onSelectionChange) return;
    if (selectedSet.has(id)) {
      onSelectionChange(selectedKeys.filter((k) => k !== id));
    } else {
      onSelectionChange([...selectedKeys, id]);
    }
  };

  if (isLoading) {
    return (
      <div className={`bg-white border border-neutral-200/80 rounded-xl shadow-sm overflow-hidden ${className}`}>
        {toolbarProps && <TableToolbar {...toolbarProps} />}
        <div className="p-4">
          <TableSkeleton rows={skeletonRows} columns={columns.length || 5} />
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className={`bg-white border border-neutral-200/80 rounded-xl shadow-sm overflow-hidden p-4 ${className}`}>
        <Error title="Failed to Load Data" message={errorMessage} onRetry={onRetry} />
      </div>
    );
  }

  return (
    <div
      className={`w-full bg-white border border-neutral-200/80 rounded-xl shadow-sm overflow-hidden flex flex-col ${className}`}
    >
      {toolbarProps && (
        <TableToolbar {...toolbarProps} selectedCount={selectedKeys.length} />
      )}

      {!data || data.length === 0 ? (
        <div className="p-6">
          <TableEmptyState
            title={emptyTitle}
            message={emptyMessage}
            action={emptyAction}
          />
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr
                className={`border-b border-neutral-200/80 bg-neutral-50/90 ${
                  stickyHeader ? 'sticky top-0 z-10' : ''
                }`}
              >
                {selectable && (
                  <th className="w-10 px-4 py-3">
                    <RowSelectionCheckbox
                      checked={allSelected}
                      indeterminate={someSelected}
                      onChange={handleToggleAll}
                      ariaLabel="Select all rows"
                    />
                  </th>
                )}
                {columns.map((col, idx) => (
                  <th
                    key={col.key || idx}
                    className={`px-4 py-3 text-xs sm:text-[13px] font-semibold text-neutral-600 tracking-wide whitespace-nowrap ${
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                        ? 'text-center'
                        : 'text-left'
                    } ${col.className || ''}`}
                  >
                    {col.sortKey || col.sortable ? (
                      <SortableTableHeader
                        label={col.header}
                        sortKey={col.sortKey || col.key}
                        currentSortBy={sortBy}
                        currentSortOrder={sortOrder}
                        onSort={onSort}
                        align={col.align}
                      />
                    ) : (
                      col.header
                    )}
                  </th>
                ))}
                {rowActions && (
                  <th className="px-4 py-3 text-xs sm:text-[13px] font-semibold text-neutral-600 tracking-wide text-right whitespace-nowrap">
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 text-[13px] lg:text-sm text-neutral-700">
              {data.map((item, idx) => {
                const id = getRowId(item, idx);
                const isSelected = selectable && selectedSet.has(id);
                const resolvedActions =
                  typeof rowActions === 'function' ? rowActions(item) : rowActions;

                return (
                  <tr
                    key={id}
                    onClick={onRowClick ? () => onRowClick(item, idx) : undefined}
                    className={`transition-colors ${
                      isSelected ? 'bg-primary/5' : 'hover:bg-neutral-50/80'
                    } ${onRowClick ? 'cursor-pointer' : ''}`}
                  >
                    {selectable && (
                      <td className="px-4 py-3">
                        <RowSelectionCheckbox
                          checked={isSelected}
                          onChange={() => handleToggleRow(id)}
                          ariaLabel={`Select row ${id}`}
                        />
                      </td>
                    )}
                    {columns.map((col, cIdx) => {
                      const content = col.render
                        ? col.render(item, idx)
                        : col.accessor
                        ? col.accessor(item, idx)
                        : item?.[col.key];
                      return (
                        <td
                          key={col.key || cIdx}
                          className={`px-4 py-3 whitespace-nowrap ${
                            col.align === 'right'
                              ? 'text-right'
                              : col.align === 'center'
                              ? 'text-center'
                              : 'text-left'
                          } ${col.cellClassName || ''}`}
                        >
                          {content}
                        </td>
                      );
                    })}
                    {rowActions && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <TableActionMenu actions={resolvedActions || []} item={item} />
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {pagination && pagination.totalPages > 1 && (
        <TablePagination
          currentPage={pagination.currentPage}
          totalPages={pagination.totalPages}
          totalItems={pagination.totalItems}
          limit={pagination.limit}
          onPageChange={pagination.onPageChange}
        />
      )}
    </div>
  );
};

export default DataTable;
