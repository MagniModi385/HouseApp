// Steps 5 to 8 on a 390 px wide touch screen: nothing may overflow sideways, and every step must work.
// The project is set up through the API (the drawing itself is covered by outline-on-phone.mjs).
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

mkdirSync('shots', { recursive: true })
const base = process.env.E2E_BASE ?? 'http://localhost:5173'
const photo = process.env.E2E_PHOTO
if (!photo) throw new Error('Set E2E_PHOTO to a house photo (at least 720 x 1000 pixels)')
const api = `${base}/api/v1`
const step = (s) => console.log('•', s)

// ---- set up the project through the API
const email = `phone${Date.now()}@example.com`
const password = 'correct horse battery'
const call = async (path, opts = {}, token) => {
  const r = await fetch(`${api}${path}`, {
    ...opts,
    headers: { ...(opts.headers ?? {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  })
  if (!r.ok) throw new Error(`${opts.method ?? 'GET'} ${path}: ${r.status} ${await r.text()}`)
  return r.status === 204 ? null : r.json()
}
const json = (body) => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const { access_token: token } = await call('/auth/register', { method: 'POST', ...json({ email, password, name: 'Phone Tester' }) })
const proj = await call('/projects', { method: 'POST', ...json({ name: 'Phone house' }) }, token)
const form = new FormData()
form.set('file', new Blob([readFileSync(photo)], { type: 'image/jpeg' }), 'house.jpg')
form.set('side', 'front')
const { image } = await call(`/projects/${proj.id}/images`, { method: 'POST', body: form }, token)
const W = image.width
const H = image.height
const rect = (a, b, c, d) => [[W * a, H * b], [W * c, H * b], [W * c, H * d], [W * a, H * d]]
const v = async () => (await call(`/projects/${proj.id}`, {}, token)).version
await call(`/images/${image.id}/planes`, { method: 'PUT', ...json({ version: await v(), planes: [{ name: 'Front', corners: rect(0.1, 0.1, 0.9, 0.9), calibration: { method: 'A', width_m: 9, height_m: 9 } }] }) }, token)
const { regions } = await call(`/images/${image.id}/regions`, { method: 'PUT', ...json({ version: await v(), regions: [{ label: 'wall', points: rect(0.1, 0.1, 0.9, 0.9) }, { label: 'window', points: rect(0.3, 0.3, 0.45, 0.45) }] }) }, token)
const materials = await call('/materials', {}, token)
const paint = materials.find((m) => m.slug === 'paint-exterior-premium')
const variant = await call(`/projects/${proj.id}/variants`, { method: 'POST', ...json({ name: 'Design 1' }) }, token)
await call(`/variants/${variant.id}/assignments`, { method: 'PUT', ...json({ version: await v(), assignments: [{ region_id: regions.find((r) => r.label === 'wall').id, material_id: paint.id, options: { colour_hex: '#B65C3A', colour_name: 'Terracotta' } }] }) }, token)
step('project set up through the API')

// ---- the phone
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'chrome', headless: true })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
const page = await context.newPage()
const logs = []
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`))
const noSideways = async (name) => {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - 390)
  if (wide > 1) throw new Error(`${name} scrolls sideways by ${wide}px`)
  step(`${name}: fits the screen`)
}

await page.goto(`${base}/login`)
await page.getByLabel('E-mail').fill(email)
await page.getByLabel('Password', { exact: true }).fill(password)
await page.getByRole('button', { name: 'Sign in' }).click()
await page.getByRole('link', { name: 'Phone house' }).click()

await page.getByRole('button', { name: /5\. Choose materials/ }).tap()
await page.getByRole('list', { name: 'Parts of the house' }).waitFor()
await page.getByRole('region', { name: 'What to buy' }).waitFor()
await noSideways('materials')
await page.getByRole('button', { name: /^Change material for/ }).first().tap()
await page.getByRole('region', { name: /^Materials for/ }).waitFor()
await noSideways('material picker')
await page.screenshot({ path: 'shots/phone-materials.png', fullPage: true })
await page.getByRole('button', { name: 'Close' }).tap()

await page.getByRole('button', { name: /6\. Preview/ }).tap()
await page.getByRole('button', { name: 'Make preview' }).tap()
await page.getByAltText('Preview').first().waitFor({ timeout: 60000 })
await noSideways('preview')
await page.getByLabel('Compare your photo and the preview').fill('70')
await page.screenshot({ path: 'shots/phone-preview.png', fullPage: true })

await page.getByRole('button', { name: /7\. Estimate/ }).tap()
await page.getByRole('button', { name: 'Work out the estimate' }).tap()
await page.getByText('Most likely total').waitFor({ timeout: 30000 })
await noSideways('estimate')
await page.screenshot({ path: 'shots/phone-estimate.png', fullPage: true })

await page.getByRole('button', { name: /8\. Report/ }).tap()
await page.getByRole('button', { name: 'Make a report' }).tap()
await page.getByRole('button', { name: /^Download the report/ }).first().waitFor({ timeout: 120000 })
await noSideways('report')
await page.screenshot({ path: 'shots/phone-report.png', fullPage: true })

console.log('page errors:', logs.length ? logs : 'none')
await browser.close()
