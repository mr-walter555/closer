import { useState } from 'react';
import { flexRender, getCoreRowModel, getSortedRowModel, useReactTable } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';

/*
  The app's one table, powered by TanStack Table (headless — the look stays ours).

  Columns are TanStack column definitions plus a `meta` for styling:
    meta.th    classes for the header cell (padding, width)
    meta.td    classes for each body cell
    meta.align 'right' for numbers (header and sort arrow line up on the right)
  Sorting is on for every column with an accessor; turn it off with `enableSorting: false`.
  Clicking a sortable header cycles: first direction → other direction → back to the original order.
*/
export default function Table({
  data,
  columns,
  getRowId = (r) => r._id,
  onRowClick,
  rowClickable = () => Boolean(onRowClick),
  rowClassName, // (row, selected) => classes; default is a plain hover
  selectedId,
  minWidth,
  caption,
  headRowClassName = 'border-b border-border',
  headerCellClassName = 'bg-surface-sunken',
  className,
  initialSorting = [],
}) {
  const [sorting, setSorting] = useState(initialSorting);
  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getRowId,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div className={cn('overflow-x-auto px-4', className)}>
      <table className="app-data-table w-full text-left" style={minWidth ? { minWidth } : undefined}>
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id} className={cn('text-meta text-primary', headRowClassName)}>
              {group.headers.map((header) => (
                <HeaderCell key={header.id} header={header} className={headerCellClassName} />
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => {
            const item = row.original;
            const selected = selectedId != null && row.id === selectedId;
            const clickable = onRowClick && rowClickable(item);
            return (
              <tr
                key={row.id}
                onClick={clickable ? () => onRowClick(item) : undefined}
                aria-selected={selectedId != null ? selected : undefined}
                className={cn(
                  'border-b border-border-subtle transition-colors duration-(--dur-fast) last:border-b-0',
                  clickable && 'cursor-pointer',
                  rowClassName ? rowClassName(item, selected) : 'hover:bg-surface-hover'
                )}
              >
                {row.getVisibleCells().map((cell, i) => (
                  <td key={cell.id} className={cn(i === 0 && 'relative', cell.column.columnDef.meta?.td)}>
                    {/* The selected row gets a navy bar on its left edge. */}
                    {i === 0 && selected && (
                      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px] bg-accent" />
                    )}
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Header cell: plain text, or a sort button whose arrow shows on hover/focus and stays once sorted. */
function HeaderCell({ header, className }) {
  const meta = header.column.columnDef.meta || {};
  const right = meta.align === 'right';
  const label = header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext());
  const sorted = header.column.getIsSorted(); // false | 'asc' | 'desc'
  const Icon = sorted === 'asc' ? ArrowUp : sorted === 'desc' ? ArrowDown : ChevronsUpDown;

  return (
    <th
      scope="col"
      aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined}
      className={cn(
        className,
        'py-2.5 text-body leading-5 font-bold whitespace-nowrap',
        right && 'text-right',
        meta.th
      )}
    >
      {header.column.getCanSort() ? (
        <button
          type="button"
          onClick={header.column.getToggleSortingHandler()}
          className={cn(
            'focus-ring group -mx-1 inline-flex items-center gap-1 rounded-sm px-1 transition-colors duration-(--dur-fast) hover:text-primary',
            sorted && 'text-primary',
            right && 'flex-row-reverse'
          )}
        >
          {label}
          <Icon
            size={12}
            aria-hidden="true"
            className={cn(
              'shrink-0 transition-opacity duration-(--dur-fast)',
              sorted ? 'opacity-100' : 'opacity-0 group-hover:opacity-70 group-focus-visible:opacity-70'
            )}
          />
        </button>
      ) : (
        label
      )}
    </th>
  );
}
