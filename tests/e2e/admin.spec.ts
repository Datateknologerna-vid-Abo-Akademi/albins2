import { expect, test, type Page } from '@playwright/test'
import type { AuditEntry, CategoryInput, SongInput } from '../../src/shared/schemas'

const initialLyrics = '<p>Första raden<br />Andra raden</p>'

test.use({ serviceWorkers: 'block' })

async function mockLibrary(page: Page) {
  const categories: (CategoryInput & { id: number })[] = [{ id: 1, name: 'Vårvisor', order: 1 }, { id: 2, name: 'Kvällsvisor', order: 2 }]
  const songs: (SongInput & { id: number })[] = [
    { id: 1, title: 'Vårens första kväll', categoryId: 1, author: 'Mira Ek', melody: 'Egen melodi', content: initialLyrics, pageNumber: 14, negativePageNumber: null, order: 1 },
    { id: 2, title: 'Hem över vattnet', categoryId: 2, author: null, melody: null, content: null, pageNumber: null, negativePageNumber: 8, order: null },
  ]
  let nextId = 3
  let failure: 401 | 403 | null = null
  const writes: string[] = []
  const audit: AuditEntry[] = []
  let nextAuditId = 1
  const record = (action: AuditEntry['action'], entityId: number, label: string, changes: AuditEntry['changes'] = []) => {
    audit.push({ id: nextAuditId++, at: Date.now(), actor: 'redaktor@example.se', action, entityId, label, changes })
  }
  const diff = (before: Record<string, unknown>, after: Record<string, unknown>) => ['title', 'author', 'melody', 'content', 'pageNumber', 'negativePageNumber', 'order', 'categoryId', 'name']
    .filter((field) => (before[field] ?? null) !== (after[field] ?? null))
    .map((field) => ({ field, before: before[field] === null || before[field] === undefined ? null : String(before[field]), after: after[field] === null || after[field] === undefined ? null : String(after[field]) }))
  await page.route('**/admin/api/**', async (route) => {
    const request = route.request()
    const [, , , resource, id] = new URL(request.url()).pathname.split('/')
    const method = request.method()
    if (failure) return route.fulfill({ status: failure, json: { error: 'Test access denial.' } })
    if (resource === 'library' && method === 'GET') return route.fulfill({ json: { categories, songs } })
    if (resource === 'audit' && method === 'GET') {
      const before = Number(new URL(request.url()).searchParams.get('before') ?? '')
      const entries = audit.filter((entry) => !before || entry.id < before).sort((a, b) => b.id - a.id).slice(0, 50)
      return route.fulfill({ json: { entries, nextBefore: null } })
    }
    if (resource !== 'songs' && resource !== 'categories') return route.fulfill({ status: 404 })
    const collections = { songs, categories }
    const index = collections[resource].findIndex((record) => record.id === Number(id))
    const body = method === 'POST' || method === 'PUT' ? request.postDataJSON() as Record<string, unknown> : {}
    if (method === 'POST') {
      if (resource === 'songs') {
        songs.push({ ...body as SongInput, id: nextId })
        record('song.create', nextId, String(body.title))
      } else {
        categories.push({ ...body as CategoryInput, id: nextId })
        record('category.create', nextId, String(body.name))
      }
      nextId += 1
    } else if (method === 'PUT' && index !== -1) {
      const before = collections[resource][index] as unknown as Record<string, unknown>
      if (resource === 'songs') songs[index] = { ...body as SongInput, id: Number(id) }
      else categories[index] = { ...body as CategoryInput, id: Number(id) }
      record(resource === 'songs' ? 'song.update' : 'category.update', Number(id), String(body.title ?? body.name), diff(before, body))
    } else if (method === 'DELETE' && index !== -1) {
      const [removed] = collections[resource].splice(index, 1) as { title?: string, name?: string }[]
      record(resource === 'songs' ? 'song.delete' : 'category.delete', Number(id), String(removed.title ?? removed.name))
    } else {
      return route.fulfill({ status: 404 })
    }
    writes.push(`${method} ${resource}`)
    await route.fulfill({ json: { ok: true } })
  })
  return { categories, songs, writes, failWith: (status: typeof failure | 401 | 403) => { failure = status } }
}

test('filters and manages songs, lyrics and categories', async ({ page }) => {
  const library = await mockLibrary(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const tab = (name: string) => page.getByRole('tab', { name, exact: true })
  const song = (title: string) => button(`${title}, redigera sång`)
  const category = (name: string) => button(`${name}, redigera kategori`)
  await page.goto('/admin')
  await expect(song('Vårens första kväll')).toBeVisible()
  await page.getByRole('searchbox', { name: 'Sök sånger' }).fill('mira')
  await expect(song('Hem över vattnet')).toHaveCount(0)
  await button('Rensa filter').click()
  await page.getByRole('combobox', { name: 'Kategori' }).selectOption('2')
  await expect(song('Vårens första kväll')).toHaveCount(0)
  await page.getByRole('searchbox', { name: 'Sök sånger' }).fill('vår')
  await expect(page.getByText('Inga sånger matchar filtren.')).toBeVisible()
  await button('Rensa filter').click()

  await tab('Kategorier').click()
  const categorySearch = page.getByRole('searchbox', { name: 'Sök kategorier' })
  await categorySearch.fill('vår')
  await expect(category('Kvällsvisor')).toHaveCount(0)
  await categorySearch.clear()
  await button('Ta bort Vårvisor').click()
  await expect(page.getByRole('dialog', { name: 'Kategorin används' })).toContainText('Flytta sångerna')
  await button('Visa sånger').click()
  await expect(page.getByRole('combobox', { name: 'Kategori' })).toHaveValue('1')
  expect(library.writes).toEqual([])
  await button('Rensa filter').click()

  await tab('Kategorier').click()
  await button('Ny kategori').click()
  await page.getByRole('textbox', { name: 'Namn' }).fill(' Demo ')
  await page.getByRole('spinbutton', { name: 'Sorteringsnummer' }).fill('3')
  await button('Skapa kategori').click()
  await category('Demo').click()
  await page.getByRole('textbox', { name: 'Namn' }).fill('Demo samling')
  await button('Spara ändringar').click()
  await expect(category('Demo samling')).toBeVisible()

  await tab('Sånger').click()
  await button('Ny sång').click()
  await page.getByRole('combobox', { name: 'Kategori' }).selectOption({ label: 'Demo samling' })
  const lyrics = page.getByRole('textbox', { name: 'Sångtext', exact: true })
  await lyrics.fill('Första raden')
  await lyrics.press('End')
  await button('Ny rad').click()
  await button('Fet').click()
  await page.keyboard.insertText('Andra raden')
  await expect(lyrics.locator('strong')).toHaveText('Andra raden')
  await lyrics.press('End')
  await button('Ny vers').click()
  if (await button('Fet').getAttribute('aria-pressed') === 'true') await button('Fet').click()
  await button('Kursiv').click()
  await page.keyboard.insertText('Andra versen')
  await expect(lyrics.locator('em')).toHaveText('Andra versen')
  await page.getByRole('group', { name: 'Sångtext: redigeringsläge' }).getByRole('button', { name: 'HTML' }).click()
  await expect(lyrics).toHaveValue(/<p>Första raden<br><strong>Andra raden<\/strong><\/p><p>/)

  await page.getByRole('textbox', { name: 'Titel' }).fill('   ')
  await button('Skapa sång').click()
  await expect(page.getByRole('alert')).toContainText('Ange titel.')
  await page.getByRole('textbox', { name: 'Titel' }).fill(' Provvisa ')
  await button('Skapa sång').click()
  await song('Provvisa').click()
  await page.getByRole('textbox', { name: 'Författare' }).fill('Någon annan')
  await button('Avbryt').click()
  await expect(page.getByRole('dialog', { name: 'Kasta ändringarna?' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('textbox', { name: 'Författare' })).toHaveValue('Någon annan')
  await button('Spara ändringar').click()
  await expect(song('Provvisa')).toBeVisible()
  expect(library.songs.find((entry) => entry.title === 'Provvisa')?.author).toBe('Någon annan')
  expect(library.songs.find((entry) => entry.title === 'Provvisa')?.content).toContain('<strong>Andra raden</strong>')

  await button('Ta bort Provvisa').click()
  await expect(button('Avbryt')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(button('Ta bort Provvisa')).toBeFocused()
  await button('Ta bort Provvisa').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Ta bort', exact: true }).click()
  await expect(song('Provvisa')).toHaveCount(0)
  await tab('Kategorier').click()
  await button('Ta bort Demo samling').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Ta bort', exact: true }).click()
  await expect(category('Demo samling')).toHaveCount(0)
  expect(library.writes).toEqual(['POST categories', 'PUT categories', 'POST songs', 'PUT songs', 'DELETE songs', 'DELETE categories'])

  await tab('Logg').click()
  const log = page.getByRole('region', { name: 'Ändringslogg' })
  await expect(log).toBeVisible()
  await expect(log).toContainText('redaktor@example.se')
  await expect(log).toContainText('Tog bort kategori')
  await expect(log).toContainText('Skapade sång')
  await expect(log).toContainText('Provvisa')
  await expect(log).toContainText('Ändrade sång')
  await expect(log).toContainText('Författare')
  await expect(log.locator('tbody tr').first()).toContainText('Tog bort kategori')
  expect(library.writes).toHaveLength(6)
})

test('preserves imported HTML and drafts when editor access fails', async ({ page }) => {
  const library = await mockLibrary(page)
  await page.goto('/admin')
  await page.getByRole('button', { name: 'Vårens första kväll, redigera sång' }).click()
  const lyrics = page.getByRole('textbox', { name: 'Sångtext', exact: true })
  await expect(lyrics).toContainText('Första raden')
  await page.getByRole('textbox', { name: 'Författare' }).fill('Ändrad författare')
  library.failWith(401)
  await page.getByRole('button', { name: 'Spara ändringar' }).click()
  await expect(page.getByRole('alert')).toContainText('Logga in via Cloudflare Access')
  await expect(page.getByRole('textbox', { name: 'Författare' })).toHaveValue('Ändrad författare')
  library.failWith(null)
  await page.getByRole('button', { name: 'Spara ändringar' }).click()
  await expect(page.getByText('Sången sparades.')).toBeVisible()
  expect(library.songs[0].content).toBe(initialLyrics)
  expect(library.songs[0].author).toBe('Ändrad författare')

  library.failWith(403)
  await page.getByRole('button', { name: 'Uppdatera' }).click()
  await expect(page.getByRole('alert')).toContainText('Du har inte redigeringsbehörighet.')
  library.failWith(null)
  await page.getByRole('button', { name: 'Försök igen' }).click()
  await expect(page.getByRole('tab', { name: 'Sånger' })).toBeVisible()
})
