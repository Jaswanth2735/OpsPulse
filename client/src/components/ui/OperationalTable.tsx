import { useId } from 'react';
import type { ReactNode } from 'react';
import { EmptyState } from './EmptyState';
import { ErrorBanner, LoadingState } from './StateFeedback';

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  width?: string;
  render: (row: T) => ReactNode;
}

interface OperationalTableProps<T> {
  caption: string;
  columns: Array<TableColumn<T>>;
  rows: T[];
  getRowKey: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  onRowInspect?: (row: T) => void;
}

export function OperationalTable<T>({
  caption,
  columns,
  rows,
  getRowKey,
  loading = false,
  error = null,
  onRetry,
  emptyTitle = 'No records found',
  emptyDescription = 'No operational records match the current filters.',
  emptyAction,
  onRowInspect,
}: OperationalTableProps<T>) {
  const captionId = useId();

  if (loading) {
    return <LoadingState rows={5} label={`Loading ${caption.toLowerCase()}...`} />;
  }

  if (error) {
    return (
      <ErrorBanner
        title={`Failed to load ${caption.toLowerCase()}`}
        message={error}
        onRetry={onRetry}
      />
    );
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
      />
    );
  }

  return (
    <div
      tabIndex={0}
      role="region"
      aria-labelledby={captionId}
      className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
    >
      <table className="w-full border-separate border-spacing-0 text-left">
        <caption id={captionId} className="visually-hidden">
          {caption}
        </caption>
        <thead>
          <tr className="h-9 bg-[var(--bg-elevated)]">
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                style={col.width ? { width: col.width } : undefined}
                className={[
                  'sticky top-0 z-10 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-[12px] font-medium uppercase tracking-[0.03em] text-[var(--text-secondary)] whitespace-nowrap',
                  col.align === 'right' ? 'text-right' : 'text-left',
                ].join(' ')}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const key = getRowKey(row);
            return (
              <tr
                key={key}
                className={[
                  'h-11 transition-colors duration-[var(--transition-fast)]',
                  onRowInspect ? 'hover:bg-[var(--bg-muted)]' : 'hover:bg-[rgba(28,35,49,0.5)]',
                ].join(' ')}
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={[
                      'border-b border-[var(--border-subtle)] px-3 py-2 text-[13px] text-[var(--text-primary)] align-middle',
                      col.align === 'right' ? 'text-right tabular-nums' : 'text-left',
                    ].join(' ')}
                  >
                    {col.render(row)}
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
