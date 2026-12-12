import { History, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { auditPageSchema, type AuditAction, type AuditChange, type AuditEntry } from '@/shared/schemas'
import { api } from '../api'
import { Button, Notice, Table } from './ui'

const actionLabels: Record<AuditAction, string> = {
  'song.create': 'Skapade sång',
  'song.update': 'Ändrade sång',
  'song.delete': 'Tog bort sång',
  'category.create': 'Skapade kategori',
  'category.update': 'Ändrade kategori',
  'category.delete': 'Tog bort kategori',
}

const fieldLabels: Record<string, string> = {
  title: 'Titel', author: 'Författare', melody: 'Melodi', content: 'Sångtext', categoryId: 'Kategori',
  pageNumber: 'Sida', negativePageNumber: 'Sida bakifrån', order: 'Sorteringsnummer', name: 'Namn',
}

const timeFormat = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short' })

function changeSummary(action: AuditAction, changes: AuditChange[]) {
  if (action.endsWith('.create') || action.endsWith('.delete')) return ''
  if (changes.length === 0) return 'Inga fält ändrade'
  return changes.map(({ field }) => fieldLabels[field] ?? field).join(', ')
}

export function AuditPanel({ refreshKey }: { refreshKey: number }) {
  const [entries, setEntries] = useState<AuditEntry[]>([])
  const [nextBefore, setNextBefore] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)

  const load = useCallback(async (before?: number) => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    if (before === undefined) setLoading(true)
    else setLoadingMore(true)
    setError('')
    try {
      const response = await api.admin.api.audit.$get(
        { query: before === undefined ? { limit: '50' } : { limit: '50', before: String(before) } },
        { init: { signal: controller.signal, cache: 'no-store' } },
      )
      if (response.status === 401 || response.status === 403) {
        setError('Loggen kräver en giltig inloggning via Cloudflare Access. Öppna redigeraren i en ny flik och logga in igen.')
        return
      }
      if (!response.ok) {
        setError('Loggen kunde inte hämtas. Försök igen.')
        return
      }
      const page = auditPageSchema.parse(await response.json())
      if (controller.signal.aborted) return
      setEntries((current) => before === undefined ? page.entries : [...current, ...page.entries])
      setNextBefore(page.nextBefore)
    } catch (cause) {
      if (controller.signal.aborted) return
      setError(cause instanceof SyntaxError ? 'Loggen kunde inte läsas. Uppdatera sidan och försök igen.' : 'Loggen kunde inte hämtas. Kontrollera anslutningen och försök igen.')
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false)
        setLoadingMore(false)
      }
    }
  }, [])

  useEffect(() => {
    void load()
    return () => request.current?.abort()
  }, [load, refreshKey])

  if (loading) return <p className="admin-form-note" role="status">Hämtar loggen…</p>

  return (
    <>
      {error && <div className="admin-alerts"><Notice error>{error}</Notice><div><Button variant="outline" onClick={() => void load()}><RefreshCw aria-hidden="true" /> Försök igen</Button></div></div>}
      <div className="admin-panel">
        {entries.length === 0 ? <p className="admin-empty" role="status"><History aria-hidden="true" className="size-4 text-faint" />Inga ändringar har loggats än.</p> : (
          <div role="region" aria-label="Ändringslogg" tabIndex={0} className="hidden overflow-x-auto focus-visible:outline-offset-[-3px] sm:block">
            <Table>
              <caption className="sr-only">Ändringslogg</caption>
              <thead>
                <tr>
                  <th scope="col">Tid</th>
                  <th scope="col">Vem</th>
                  <th scope="col">Händelse</th>
                  <th scope="col">Objekt</th>
                  <th scope="col">Ändrade fält</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => <tr key={entry.id}>
                  <td className="whitespace-nowrap tabular-nums">{timeFormat.format(entry.at)}</td>
                  <th scope="row" className="font-normal whitespace-nowrap">{entry.actor}</th>
                  <td className="whitespace-nowrap">{actionLabels[entry.action]}</td>
                  <td className="wrap-anywhere">{entry.label}</td>
                  <td className="wrap-anywhere admin-cell-meta">{changeSummary(entry.action, entry.changes) || '-'}</td>
                </tr>)}
              </tbody>
            </Table>
          </div>
        )}
        {entries.length > 0 && <ul className="admin-log-cards" role="list">
          {entries.map((entry) => <li key={entry.id}>
            <div className="flex items-baseline justify-between gap-3">
              <strong>{actionLabels[entry.action]}</strong>
              <time className="admin-cell-meta" dateTime={new Date(entry.at).toISOString()}>{timeFormat.format(entry.at)}</time>
            </div>
            <p className="wrap-anywhere">{entry.label}</p>
            <p className="admin-cell-meta wrap-anywhere">{entry.actor}{changeSummary(entry.action, entry.changes) ? ` · ${changeSummary(entry.action, entry.changes)}` : ''}</p>
          </li>)}
        </ul>}
        {nextBefore !== null && <div className="admin-table-foot"><span>{entries.length} händelser</span><Button variant="outline" size="sm" disabled={loadingMore} onClick={() => void load(nextBefore)}>{loadingMore ? 'Hämtar…' : 'Visa fler'}</Button></div>}
        {nextBefore === null && entries.length > 0 && <div className="admin-table-foot"><span>{entries.length} händelser</span></div>}
      </div>
    </>
  )
}
