import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Download,
  RotateCw,
  Search,
  X,
} from '@/lib/icons';
import { Button, EmptyState, Menu, Skeleton } from './ui';

/*
  Client-side data table for back-office pages.

  columns: [{
    key, header,
    cell(row)        → what to render
    sortValue(row)   → enables sorting on this column (string | number | Date)
    csv(row)         → value for CSV export (falls back to sortValue)
    align: 'right', width: 'w-32', hideBelow: 'sm' | 'md' | 'lg'
  }]
  rows            array, or null while loading
  searchText(row) → text matched by the search box (omit to hide search)
  filters         [{ key, label, options: [{ value, label }], get(row) }]
  bulkActions     [{ label, icon, onClick(selectedRows), danger }]   (adds checkboxes)
  exportFilename  'orders' → enables "Export CSV" of the current filtered view
  empty           { icon, title, hint, action } — when there are no rows at all
  noun            'order' → used in counts and "No matching orders"
*/

const HIDE = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell' };

function compare(a, b) {
  if (a == null) return 1;
  if (b == null) return -1;
  if (a instanceof Date || b instanceof Date) return new Date(a) - new Date(b);
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

function toCsv(columns, rows) {
  const cols = columns.filter((c) => c.csv || c.sortValue);
  const esc = (v) => {
    const s = v == null ? '' : v instanceof Date ? v.toISOString() : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = cols.map((c) => esc(typeof c.header === 'string' ? c.header : c.key)).join(',');
  const body = rows.map((r) => cols.map((c) => esc((c.csv || c.sortValue)(r))).join(','));
  return [head, ...body].join('\n');
}

function download(filename, text) {
  // Start with a byte-order mark (U+FEFF) so Excel reads ₦ correctly.
  const bom = String.fromCharCode(0xfeff);
  const url = URL.createObjectURL(new Blob([bom, text], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function DataTable({
  columns,
  rows,
  error,
  onRetry,
  getRowId = (r) => r._id,
  searchText,
  searchPlaceholder = 'Search',
  filters = [],
  defaultSort,
  onRowClick,
  rowLabel,
  bulkActions,
  exportFilename,
  empty,
  noun = 'item',
  pageSize = 25,
  toolbarExtra,
}) {
  const [query, setQuery] = useState('');
  const [filterValues, setFilterValues] = useState({});
  const [sort, setSort] = useState(defaultSort || null); // { key, dir: 'asc' | 'desc' }
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState(() => new Set());

  const filtering = Boolean(query.trim()) || Object.values(filterValues).some((v) => v !== undefined && v !== '');

  const visible = useMemo(() => {
    if (!rows) return null;
    const q = query.trim().toLowerCase();
    let out = rows.filter((r) => {
      if (q && searchText && !searchText(r).toLowerCase().includes(q)) return false;
      return filters.every(
        (f) => filterValues[f.key] === undefined || filterValues[f.key] === '' || f.get(r) === filterValues[f.key]
      );
    });
    const col = sort && columns.find((c) => c.key === sort.key);
    if (col?.sortValue) {
      out = [...out].sort((a, b) => compare(col.sortValue(a), col.sortValue(b)) * (sort.dir === 'asc' ? 1 : -1));
    }
    return out;
  }, [rows, query, filterValues, sort, columns, filters, searchText]);

  // Reset to the first page whenever the view changes; drop selections that are no longer visible.
  useEffect(() => setPage(0), [query, filterValues, sort]);
  useEffect(() => {
    if (!visible) return;
    const ids = new Set(visible.map(getRowId));
    setSelected((s) => new Set([...s].filter((id) => ids.has(id))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const total = visible?.length || 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, pages - 1);
  const pageRows = visible ? visible.slice(current * pageSize, current * pageSize + pageSize) : [];
  const selectable = Boolean(bulkActions?.length);
  const selectedRows = visible ? visible.filter((r) => selected.has(getRowId(r))) : [];
  const allOnPage = pageRows.length > 0 && pageRows.every((r) => selected.has(getRowId(r)));
  const colCount = columns.length + (selectable ? 1 : 0);

  const toggleSort = (col) => {
    if (!col.sortValue) return;
    setSort((s) =>
      s?.key === col.key ? { key: col.key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key: col.key, dir: 'asc' }
    );
  };
  const toggleRow = (id) =>
    setSelected((s) => {
      const next = new Set(s);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  const togglePage = () =>
    setSelected((s) => {
      const next = new Set(s);
      pageRows.forEach((r) => (allOnPage ? next.delete(getRowId(r)) : next.add(getRowId(r))));
      return next;
    });
  const clearFilters = () => {
    setQuery('');
    setFilterValues({});
  };

  const plural = (n) => `${n} ${noun}${n === 1 ? '' : 's'}`;

  return (
    <div className="card overflow-hidden">
      {/* Toolbar — swaps to the bulk-action bar while rows are selected. */}
      <div className="flex min-h-14 flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        {selectedRows.length > 0 ? (
          <>
            <span className="px-1 text-body font-medium" aria-live="polite">
              {selectedRows.length} selected
            </span>
            <Button variant="tertiary" size="sm" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
            <div className="ml-auto flex flex-wrap gap-2">
              {bulkActions.map((a) => (
                <Button
                  key={a.label}
                  size="sm"
                  variant={a.danger ? 'danger' : 'secondary'}
                  icon={a.icon}
                  onClick={() => a.onClick(selectedRows)}
                >
                  {a.label}
                </Button>
              ))}
            </div>
          </>
        ) : (
          <>
            {searchText && (
              <div className="field-shell flex h-10 w-full items-center gap-2 rounded-xs! px-3 sm:w-64">
                <Search size={15} className="shrink-0 text-icon" aria-hidden="true" />
                <input
                  type="search"
                  aria-label={searchPlaceholder}
                  placeholder={searchPlaceholder}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-body text-primary outline-none placeholder:text-tertiary [&::-webkit-search-cancel-button]:hidden"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="icon-btn-sm -mr-2"
                    aria-label="Clear search"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            )}
            {filters.map((f) => {
              const value = filterValues[f.key];
              const active = value !== undefined && value !== '';
              const label = active ? f.options.find((o) => o.value === value)?.label : 'All';
              return (
                <Menu
                  key={f.key}
                  align="left"
                  trigger={(props) => (
                    <button
                      {...props}
                      type="button"
                      className={`btn-secondary btn-sm ${active ? 'border-dashed' : ''}`}
                    >
                      <span className="text-tertiary">{f.label}:</span>
                      <span className={active ? 'font-semibold' : ''}>{label}</span>
                      <ChevronDown size={14} className="text-icon" aria-hidden="true" />
                    </button>
                  )}
                  items={[
                    { label: 'All', checked: !active, onClick: () => setFilterValues((v) => ({ ...v, [f.key]: '' })) },
                    ...f.options.map((o) => ({
                      label: o.label,
                      checked: value === o.value,
                      onClick: () => setFilterValues((v) => ({ ...v, [f.key]: o.value })),
                    })),
                  ]}
                />
              );
            })}
            {filtering && (
              <Button variant="tertiary" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            )}
            <div className="ml-auto flex items-center gap-2">
              {toolbarExtra}
              {exportFilename && (
                <Button
                  variant="tertiary"
                  size="sm"
                  icon={Download}
                  disabled={!visible?.length}
                  onClick={() =>
                    download(`${exportFilename}-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(columns, visible))
                  }
                >
                  Export CSV
                </Button>
              )}
            </div>
          </>
        )}
      </div>

      <div className="overflow-x-auto px-4">
        <table className="app-data-table w-full border-collapse text-body">
          <thead>
            <tr className="border-b border-border">
              {selectable && (
                <th scope="col" className="w-10 pl-4">
                  <input
                    type="checkbox"
                    className="size-4 rounded-sm accent-accent"
                    checked={allOnPage}
                    onChange={togglePage}
                    aria-label="Select all on this page"
                    disabled={!pageRows.length}
                  />
                </th>
              )}
              {columns.map((col) => {
                const sorted = sort?.key === col.key ? sort.dir : null;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={sorted ? (sorted === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={`bg-surface-sunken px-4 py-2.5 text-body leading-5 font-bold whitespace-nowrap text-primary ${col.align === 'right' ? 'text-right' : 'text-left'} ${col.width || ''} ${HIDE[col.hideBelow] || ''}`}
                  >
                    {col.sortValue ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col)}
                        className={`focus-ring group -mx-2 inline-flex h-7 items-center gap-1 rounded-md px-2 transition-colors duration-(--dur-fast) hover:bg-surface-active hover:text-primary ${sorted ? 'text-primary' : ''}`}
                      >
                        {col.header}
                        {sorted === 'asc' ? (
                          <ArrowUp size={13} aria-hidden="true" />
                        ) : sorted === 'desc' ? (
                          <ArrowDown size={13} aria-hidden="true" />
                        ) : (
                          <ChevronsUpDown
                            size={13}
                            aria-hidden="true"
                            className="text-icon-muted opacity-0 transition-opacity group-hover:opacity-100"
                          />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {!rows &&
              !error &&
              Array.from({ length: 8 }).map((_, i) => (
                <tr key={i} className="border-b border-border last:border-0" aria-hidden="true">
                  {Array.from({ length: colCount }).map((__, j) => (
                    <td key={j} className="h-12 px-4">
                      <Skeleton className="h-3 w-3/4" />
                    </td>
                  ))}
                </tr>
              ))}

            {error && !rows && (
              <tr>
                <td colSpan={colCount}>
                  <EmptyState
                    size="sm"
                    icon={RotateCw}
                    title={`Couldn't load ${noun}s`}
                    hint="Check your connection and try again."
                    action={
                      onRetry && (
                        <Button size="sm" icon={RotateCw} onClick={onRetry}>
                          Try again
                        </Button>
                      )
                    }
                  />
                </td>
              </tr>
            )}

            {rows && rows.length === 0 && (
              <tr>
                <td colSpan={colCount}>
                  <EmptyState {...empty} />
                </td>
              </tr>
            )}

            {rows && rows.length > 0 && total === 0 && (
              <tr>
                <td colSpan={colCount}>
                  <EmptyState
                    icon={Search}
                    title={`No matching ${noun}s`}
                    hint="Try a different search or clear the filters."
                    action={<Button onClick={clearFilters}>Clear filters</Button>}
                  />
                </td>
              </tr>
            )}

            {pageRows.map((row) => {
              const id = getRowId(row);
              const isSelected = selected.has(id);
              return (
                <tr
                  key={id}
                  tabIndex={onRowClick ? 0 : undefined}
                  aria-label={onRowClick && rowLabel ? rowLabel(row) : undefined}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  onKeyDown={
                    onRowClick ? (e) => e.key === 'Enter' && e.target === e.currentTarget && onRowClick(row) : undefined
                  }
                  className={`border-b border-border transition-colors duration-(--dur-fast) last:border-0 focus-visible:bg-surface-hover focus-visible:outline-none focus-visible:[box-shadow:inset_0_0_0_2px_var(--text-tertiary)] ${
                    isSelected
                      ? 'bg-surface-active'
                      : onRowClick
                        ? 'cursor-pointer hover:bg-surface-hover'
                        : 'hover:bg-surface-hover/60'
                  }`}
                >
                  {selectable && (
                    <td className="w-10 pl-4" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        className="size-4 rounded-sm accent-accent"
                        checked={isSelected}
                        onChange={() => toggleRow(id)}
                        aria-label={`Select ${rowLabel ? rowLabel(row) : noun}`}
                      />
                    </td>
                  )}
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`h-12 px-4 ${col.align === 'right' ? 'text-right tabular-nums' : ''} ${HIDE[col.hideBelow] || ''}`}
                    >
                      {col.cell(row)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {rows && total > 0 && (
        <div className="flex h-12 items-center justify-between border-t border-border px-4 text-meta text-tertiary">
          <span aria-live="polite">
            {total > pageSize
              ? `${current * pageSize + 1}–${Math.min(total, (current + 1) * pageSize)} of ${total}`
              : plural(total)}
            {filtering && rows.length !== total && (
              <span className="text-tertiary"> · filtered from {rows.length}</span>
            )}
          </span>
          {pages > 1 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="icon-btn"
                disabled={current === 0}
                onClick={() => setPage(current - 1)}
                aria-label="Previous page"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="px-1 tabular-nums">
                {current + 1} / {pages}
              </span>
              <button
                type="button"
                className="icon-btn"
                disabled={current >= pages - 1}
                onClick={() => setPage(current + 1)}
                aria-label="Next page"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
