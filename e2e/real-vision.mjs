// Uploads photos one by one into a fresh project and reports what the screen says about each,
// using whatever photo-check model the stack is configured with.
//   E2E_PHOTOS="D:\a.jpg=accept,D:\b.jpg=reject" node real-vision.mjs
// "accept" means the photo must be usable (Looks good or Usable, with notes); "reject" means "Can't be used".
// Free model tiers need a pause between photos: E2E_GAP_MS (default 22000).
import { basename } from 'node:path'
import { chromium } from 'playwright-core'

const base = process.env.E2E_BASE ?? 'http://localhost:5173'
const list = (process.env.E2E_PHOTOS ?? '').split(',').filter(Boolean).map((item) => {
  const at = item.lastIndexOf('=')
  return { path: item.slice(0, at), expect: item.slice(at + 1) }
})
if (list.length === 0) throw new Error('Set E2E_PHOTOS to path=accept|reject, comma separated')
const gap = Number(process.env.E2E_GAP_MS ?? 22000)

const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1300, height: 1200 } })
const email = `vision${Date.now()}@example.com`
await page.goto(`${base}/register`)
await page.getByLabel('Your name').fill('Vision Tester')
await page.getByLabel('E-mail').fill(email)
await page.getByLabel('Password', { exact: true }).fill('correct horse battery')
await page.getByLabel('Confirm password').fill('correct horse battery')
await page.getByRole('button', { name: 'Create account' }).click()
await page.getByLabel('New project name').fill('Vision check')
await page.getByRole('button', { name: 'Create project' }).click()
await page.getByRole('link', { name: 'Vision check' }).click()
await page.getByRole('button', { name: /2\. Upload photos/ }).click()

let wrong = 0
for (const [i, photo] of list.entries()) {
  if (i > 0) await page.waitForTimeout(gap)
  const name = basename(photo.path)
  const started = Date.now()
  await page.getByLabel('Choose photos').setInputFiles(photo.path)
  const card = page.getByRole('listitem').filter({ hasText: name })
  await card.waitFor({ timeout: 30000 })
  await page.waitForFunction(
    (n) => {
      const li = [...document.querySelectorAll('li')].find((x) => x.textContent?.includes(n))
      return li && /Looks good|Usable, with notes|Can't be used|Automatic check delayed/.test(li.textContent ?? '')
    },
    name,
    { timeout: 180000 },
  )
  const text = (await card.innerText()).replace(/\n+/g, ' | ')
  const usable = /Looks good|Usable, with notes/.test(text)
  const refused = /Can't be used/.test(text)
  const pending = /Automatic check delayed/.test(text)
  const ok = (photo.expect === 'accept' && usable) || (photo.expect === 'reject' && refused)
  if (!ok) wrong += 1
  console.log(`${ok ? 'OK ' : 'BAD'} expected ${photo.expect.padEnd(6)} ${pending ? 'PENDING' : usable ? 'usable ' : refused ? 'refused' : '?      '} ${((Date.now() - started) / 1000).toFixed(0)}s  ${text.slice(0, 200)}`)
  // remove each photo again so the next one is judged alone
  await card.getByRole('button', { name: 'Remove' }).click({ timeout: 8000 }).catch(() => {})
  await card.waitFor({ state: 'detached', timeout: 8000 }).catch(() => {})
}
console.log(wrong === 0 ? 'all as expected' : `${wrong} not as expected`)
await browser.close()
