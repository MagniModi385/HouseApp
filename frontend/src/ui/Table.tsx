import type { ReactNode } from 'react'

import { cn } from './cn'

export interface TableColumn<Row> {
  key: string
  /** The column title. Shown above the column, and next to each value on a phone. */
  header: string
  cell: (row: Row) => ReactNode
  align?: 'left' | 'right'
  /** The first cell of a row names it (for screen readers). */
  rowHeader?: boolean
  /** Hide the column title above the column, for example for a column of buttons. */
  hideHeader?: boolean
}

interface TableProps<Row> {
  /** Names the table for screen readers. */
  caption: string
  columns: TableColumn<Row>[]
  rows: Row[]
  rowKey: (row: Row) => string
  /** A last row, for totals. One cell per column. */
  footer?: ReactNode[]
  /** Shown instead of the table when there are no rows. */
  empty?: ReactNode
  className?: string
}

/**
 * A table that turns into stacked rows under 640 px: each cell then shows its column title in front
 * of the value, so nothing needs to scroll sideways.
 */
export function Table<Row>({ caption, columns, rows, rowKey, footer, empty, className }: TableProps<Row>) {
  if (rows.length === 0 && empty) return <>{empty}</>

  return (
    <table className={cn('w-full border-collapse text-body max-sm:block', className)}>
      <caption className="sr-only">{caption}</caption>
      <thead className="max-sm:sr-only">
        <tr className="border-b border-line-strong">
          {columns.map((column) => (
            <th
              key={column.key}
              scope="col"
              className={cn(
                'px-3 py-2 text-label font-medium text-ink-soft',
                column.align === 'right' ? 'text-right' : 'text-left',
              )}
            >
              {column.hideHeader ? <span className="sr-only">{column.header}</span> : column.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="max-sm:block">
        {rows.map((row) => (
          <tr
            key={rowKey(row)}
            className="border-b border-line align-top max-sm:block max-sm:py-2"
          >
            {columns.map((column) => {
              const Cell = column.rowHeader ? 'th' : 'td'
              return (
                <Cell
                  key={column.key}
                  scope={column.rowHeader ? 'row' : undefined}
                  data-label={column.hideHeader ? undefined : column.header}
                  className={cn(
                    'px-3 py-2.5 font-normal tabular-nums max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-4 max-sm:px-0 max-sm:py-1',
                    'max-sm:before:text-small max-sm:before:text-ink-soft max-sm:before:content-[attr(data-label)]',
                    column.align === 'right' ? 'text-right max-sm:text-right' : 'text-left max-sm:text-right',
                    column.rowHeader && 'font-medium text-ink',
                  )}
                >
                  {column.cell(row)}
                </Cell>
              )
            })}
          </tr>
        ))}
      </tbody>
      {footer && (
        <tfoot className="max-sm:block">
          <tr className="border-t-2 border-line-strong font-semibold max-sm:block max-sm:py-2">
            {footer.map((cell, index) => (
              <td
                key={index}
                data-label={columns[index]?.hideHeader ? undefined : columns[index]?.header}
                className={cn(
                  'px-3 py-2.5 tabular-nums max-sm:flex max-sm:justify-between max-sm:gap-4 max-sm:px-0 max-sm:py-1',
                  'max-sm:before:text-small max-sm:before:font-normal max-sm:before:text-ink-soft max-sm:before:content-[attr(data-label)]',
                  columns[index]?.align === 'right' ? 'text-right' : 'text-left',
                )}
              >
                {cell}
              </td>
            ))}
          </tr>
        </tfoot>
      )}
    </table>
  )
}
