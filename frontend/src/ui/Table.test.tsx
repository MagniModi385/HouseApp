import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { Table, type TableColumn } from './Table'

resetAfterEachTest()

interface Row {
  id: string
  name: string
  qty: number
}

const columns: TableColumn<Row>[] = [
  { key: 'name', header: 'Material', cell: (r) => r.name, rowHeader: true },
  { key: 'qty', header: 'Litres', cell: (r) => r.qty, align: 'right' },
  { key: 'buy', header: 'Buy', cell: () => <button type="button">Buy</button>, hideHeader: true },
]

const rows: Row[] = [
  { id: 'a', name: 'Exterior paint', qty: 20 },
  { id: 'b', name: 'Primer', qty: 8 },
]

describe('Table', () => {
  it('is a real table with a caption, column headers and row headers', () => {
    render(<Table caption="What to buy" columns={columns} rows={rows} rowKey={(r) => r.id} />)
    const table = screen.getByRole('table', { name: 'What to buy' })
    expect(within(table).getAllByRole('columnheader')).toHaveLength(3)
    expect(within(table).getByRole('rowheader', { name: 'Exterior paint' })).toBeInTheDocument()
    expect(within(table).getAllByRole('row')).toHaveLength(3)
    expect(within(table).getByRole('cell', { name: '8' })).toHaveAttribute('data-label', 'Litres')
  })

  it('labels each cell with its column title for the stacked phone layout', () => {
    render(<Table caption="x" columns={columns} rows={rows} rowKey={(r) => r.id} />)
    // the button column has no title, so no label is drawn in front of it
    expect(screen.getAllByRole('button', { name: 'Buy' })[0].closest('td')).not.toHaveAttribute('data-label')
    expect(screen.getByRole('cell', { name: '20' })).toHaveAttribute('data-label', 'Litres')
  })

  it('has a totals row', () => {
    render(
      <Table caption="x" columns={columns} rows={rows} rowKey={(r) => r.id} footer={['Total', '28', '']} />,
    )
    expect(screen.getByRole('cell', { name: 'Total' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: '28' })).toBeInTheDocument()
  })

  it('shows the empty message instead of an empty table', () => {
    render(<Table caption="x" columns={columns} rows={[]} rowKey={(r) => r.id} empty={<p>Nothing to buy yet</p>} />)
    expect(screen.getByText('Nothing to buy yet')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('becomes stacked rows under 640 px (classes that do it)', () => {
    render(<Table caption="x" columns={columns} rows={rows} rowKey={(r) => r.id} />)
    expect(screen.getByRole('table')).toHaveClass('max-sm:block')
    expect(screen.getAllByRole('row')[1]).toHaveClass('max-sm:block')
  })
})
