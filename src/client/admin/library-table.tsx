import {
  flexRender, getCoreRowModel, getPaginationRowModel, getSortedRowModel, useReactTable,
  type ColumnDef, type RowData, type SortingState,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Inbox } from 'lucide-react'
import { useId, useState } from 'react'
import { Button, Table, cn } from './ui'

declare module '@tanstack/react-table' {
  interface ColumnMeta<TData extends RowData, TValue> {
    headerClass?: string
    cellClass?: string
    rowHeader?: boolean
  }
}

export const swedishSort = new Intl.Collator('sv', { numeric: true, sensitivity: 'base' })

export function LibraryTable<T extends { id: number }>({ data, columns, label, emptyMessage, defaultSort }: {
  data: T[]
  columns: ColumnDef<T>[]
  label: string
  emptyMessage: string
  defaultSort: SortingState
}) {
  const captionId = useId()
  const [sorting, setSorting] = useState(defaultSort)
  const table = useReactTable({
    data, columns, state: { sorting }, onSortingChange: setSorting,
    getRowId: ({ id }) => String(id), enableMultiSort: false, enableSortingRemoval: false,
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(), getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageIndex: 0, pageSize: 20 } },
  })
  const { pageIndex, pageSize } = table.getState().pagination
  const rows = table.getRowModel().rows
  const pageCount = table.getPageCount()

  return (
    <>
      <div role="region" aria-labelledby={captionId} tabIndex={0} className="overflow-x-auto focus-visible:outline-offset-[-3px]">
        <Table>
          <caption id={captionId} className="sr-only">{label}</caption>
          <thead>
            {table.getHeaderGroups().map((group) => <tr key={group.id}>
              {group.headers.map((header) => {
                const sort = header.column.getIsSorted()
                const canSort = header.column.getCanSort()
                const SortIcon = sort === 'asc' ? ArrowUp : sort === 'desc' ? ArrowDown : ArrowUpDown
                return (
                  <th key={header.id} scope="col" aria-sort={sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : undefined} className={cn(canSort ? '' : 'px-4 py-2', header.column.columnDef.meta?.headerClass)}>
                    {header.isPlaceholder ? null : canSort ? (
                      <button type="button" className="admin-sort" data-sorted={sort || undefined} aria-description="Sorterbar" onClick={header.column.getToggleSortingHandler()}>
                        {flexRender(header.column.columnDef.header, header.getContext())} <SortIcon aria-hidden="true" className={cn('size-3.5', sort ? 'opacity-100' : 'opacity-45')} />
                      </button>
                    ) : flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                )
              })}
            </tr>)}
          </thead>
          <tbody>
            {rows.map((row) => <tr key={row.id}>
              {row.getVisibleCells().map((cell) => {
                const { meta } = cell.column.columnDef
                const Cell = meta?.rowHeader ? 'th' : 'td'
                return (
                  <Cell key={cell.id} scope={meta?.rowHeader ? 'row' : undefined} className={cn('px-4 py-2.5', meta?.cellClass)}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </Cell>
                )
              })}
            </tr>)}
          </tbody>
        </Table>
      </div>
      {data.length === 0 ? <p className="admin-empty" role="status"><Inbox aria-hidden="true" className="size-4 text-faint" />{emptyMessage}</p> : (
        <div className="admin-table-foot">
          <p role="status">
            {data.length === 1 ? '1 träff' : `${data.length} träffar`}
            {pageCount > 1 && rows.length > 0 && `, visar ${pageIndex * pageSize + 1} till ${pageIndex * pageSize + rows.length}`}
          </p>
          {pageCount > 1 && <div className="flex gap-1.5">
            <Button variant="outline" size="sm" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}><ChevronLeft aria-hidden="true" /> Föregående</Button>
            <Button variant="outline" size="sm" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>Nästa <ChevronRight aria-hidden="true" /></Button>
          </div>}
        </div>
      )}
    </>
  )
}
