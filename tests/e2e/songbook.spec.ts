import { expect, test } from '@playwright/test'
import { createSessionToken } from '../../src/server/services/session'

const signingKey = 'local-browser-test-signing-key-not-for-deploy'

test('loads the static shell without exposing the songbook or editor library', async ({ request }) => {
  const shell = await request.get('/search', { headers: { 'Sec-Fetch-Mode': 'navigate' } })
  expect(shell.status()).toBe(200)
  expect(await shell.text()).toContain('id="root"')
  expect((await request.get('/api/songbook')).status()).toBe(401)
  expect((await request.get('/admin/api/library')).status()).toBe(401)
  expect((await request.get('/api/song/42', { headers: { 'Sec-Fetch-Mode': 'navigate' } })).status()).toBe(404)
})

test('downloads once, finds lyrics, titles and page numbers, and keeps deep links offline', async ({ page, context, baseURL }) => {
  const { token } = await createSessionToken(signingKey)
  await context.addCookies([{ name: 'albins_download', value: token, domain: new URL(baseURL!).hostname, path: '/api/songbook', httpOnly: true, sameSite: 'Strict' }])
  const requests: string[] = []
  page.on('request', (request) => requests.push(new URL(request.url()).pathname))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Skål!', exact: true }).click()
  await expect(page).toHaveURL(/\/categories$/)
  await expect(page.getByRole('heading', { name: 'Categories' })).toBeVisible()
  await page.getByRole('link', { name: 'Search', exact: true }).click()
  const query = page.getByRole('searchbox', { name: 'Search songs' })
  for (const sample of ['Månskensvisa', 'Månskensvsa', 'Kristallvinden', '12', '-3']) {
    await query.fill(sample)
    await expect(page.getByRole('link', { name: /Månskensvisa/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /Skymningssång/ })).toHaveCount(0)
  }
  await query.fill('heltokäntord')
  await expect(page.getByRole('link', { name: /Månskensvisa/ })).toHaveCount(0)
  await query.fill('Kristallvinden')
  await expect(page.getByRole('link', { name: /Månskensvisa/ })).toBeVisible()
  if (process.env.ALBINS_CAPTURE === '1') await page.screenshot({ path: '.wrangler/evidence/search-after.png' })
  await page.getByRole('link', { name: /Månskensvisa/ }).click()
  await expect(page).toHaveURL(/\/song\/42$/)
  await expect(page.getByText('Kristallvinden över havet.', { exact: false })).toBeVisible()
  if (process.env.ALBINS_CAPTURE === '1') await page.screenshot({ path: '.wrangler/evidence/song-after.png' })
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Månskensvisa' })).toBeVisible()
  await expect(page.getByText('Kristallvinden över havet.', { exact: false })).toBeVisible()
  await page.getByRole('link', { name: 'Search', exact: true }).click()
  await query.fill('12')
  await expect(page.getByRole('link', { name: /Månskensvisa/ })).toBeVisible()
  expect(requests.filter((path) => path === '/api/songbook')).toHaveLength(1)
  expect(requests.filter((path) => /\/assets\/admin-/.test(path))).toHaveLength(0)
  const cached = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (key) => {
    return (await (await caches.open(key)).keys()).map((request) => new URL(request.url).pathname)
  }))).flat())
  expect(cached).toContain('/index.html')
  expect(cached.some((path) => path.startsWith('/api/') || /\/assets\/admin-/.test(path))).toBe(false)
})

test('reader arrows and swipe turn the page the same way', async ({ browser, baseURL }) => {
  const { token } = await createSessionToken(signingKey)
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true })
  await context.addCookies([{ name: 'albins_download', value: token, domain: new URL(baseURL!).hostname, path: '/api/songbook', httpOnly: true, sameSite: 'Strict' }])
  const page = await context.newPage()
  await page.goto('/')
  await page.getByRole('button', { name: 'Skål!', exact: true }).click()
  await expect(page).toHaveURL(/\/categories$/)
  await page.goto('/song/42')
  await expect(page.getByRole('heading', { name: 'Månskensvisa' })).toBeVisible()

  const titleSize = (selector: string) => page.evaluate((target) => {
    const title = document.querySelector(target + ' .public-song-title')
    return title ? getComputedStyle(title).fontSize : null
  }, selector)

  // The neighbour must already look like the card it becomes, or the swipe
  // ends with a visible font and layout jump.
  const peekSize = await titleSize('.public-stack > .public-sheet--peek:last-child')
  expect(peekSize).not.toBeNull()

  const swipe = async (from: number, to: number) => {
    await page.evaluate(({ from, to }) => {
      const target = document.querySelector('.public-sheet--active')
      if (!target) throw new Error('No active sheet')
      const touch = (x: number) => new Touch({ identifier: 1, target, clientX: x, clientY: 400 })
      target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [touch(from)], changedTouches: [touch(from)] }))
      target.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, touches: [touch(to)], changedTouches: [touch(to)] }))
      target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [touch(to)] }))
    }, { from, to })
  }

  const stackHeight = () => page.evaluate(() => Math.round(document.querySelector('.public-stack')!.getBoundingClientRect().height))
  await swipe(320, 80)
  // The stack must already have the incoming card's height when the swap happens.
  await page.waitForTimeout(440)
  const heightBeforeSwap = await stackHeight()
  await expect(page).toHaveURL(/\/song\/43$/)
  await expect(page.getByRole('heading', { name: 'Skymningssång' })).toBeVisible()
  expect(await titleSize('.public-sheet--active')).toBe(peekSize)
  expect(Math.abs((await stackHeight()) - heightBeforeSwap)).toBeLessThanOrEqual(8)

  await swipe(80, 320)
  await expect(page).toHaveURL(/\/song\/42$/)
  await expect(page.getByRole('heading', { name: 'Månskensvisa' })).toBeVisible()

  await page.keyboard.press('ArrowRight')
  await expect(page).toHaveURL(/\/song\/43$/)
  await expect(page.getByRole('heading', { name: 'Skymningssång' })).toBeVisible()
  await context.close()
})

test('deep links before the first download return to the start screen', async ({ page }) => {
  await page.goto('/song/42')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('button', { name: 'Skål!', exact: true })).toBeVisible()
  await page.goto('/categories')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('button', { name: 'Skål!', exact: true })).toBeVisible()
})
