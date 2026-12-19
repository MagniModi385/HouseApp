// Screenshots and checks for steps 5 and 6 (materials with the Phase 11 guidance, and the preview),
// on a desktop and on a 390 px phone. The project is set up through the API: a 3-storey house near
// the sea with an ACP panel wall, a mild steel railing, a slate zone and brick-look tiles on the parapet,
// so the guidance has warnings and suggestions to show.
//
//   E2E_PHOTO=D:/.../house_09.jpg E2E_CHANNEL=msedge node materials-screens.mjs
//
// Writes ../docs/screens/materials-*.png, preview-*.png and guidance-*.png.
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const out = process.env.E2E_OUT ?? '../docs/screens'
mkdirSync(out, { recursive: true })
const base = process.env.E2E_BASE ?? 'http://localhost:5173'
const photo = process.env.E2E_PHOTO
if (!photo) throw new Error('Set E2E_PHOTO to a house photo (at least 720 x 1000 pixels)')
const api = `${base}/api/v1`
const step = (s) => console.log('•', s)

// ---- set up the project through the API
const email = `shots${Date.now()}@example.com`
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
const { access_token: token } = await call('/auth/register', { method: 'POST', ...json({ email, password, name: 'Asha Rao' }) })
const proj = await call('/projects', { method: 'POST', ...json({ name: 'Rao family house' }) }, token)
const form = new FormData()
form.set('file', new Blob([readFileSync(photo)], { type: 'image/jpeg' }), 'house.jpg')
form.set('side', 'front')
const { image } = await call(`/projects/${proj.id}/images`, { method: 'POST', body: form }, token)
const W = image.width
const H = image.height
const rect = (a, b, c, d) => [[W * a, H * b], [W * c, H * b], [W * c, H * d], [W * a, H * d]]
const version = async () => (await call(`/projects/${proj.id}`, {}, token)).version
await call(`/images/${image.id}/planes`, { method: 'PUT', ...json({ version: await version(), planes: [{ name: 'Front', corners: rect(0.08, 0.08, 0.92, 0.92), calibration: { method: 'A', width_m: 10, height_m: 9 } }] }) }, token)
const { regions } = await call(`/images/${image.id}/regions`, {
  method: 'PUT',
  ...json({
    version: await version(),
    regions: [
      { label: 'wall', points: rect(0.1, 0.22, 0.9, 0.9) },
      { label: 'window', points: rect(0.3, 0.4, 0.45, 0.55) },
      { label: 'window', points: rect(0.58, 0.4, 0.73, 0.55) },
      { label: 'custom_zone', points: rect(0.1, 0.72, 0.9, 0.9) },
      { label: 'pillar', points: rect(0.1, 0.22, 0.16, 0.72) },
      { label: 'parapet', points: rect(0.1, 0.12, 0.9, 0.22) },
      { label: 'railing', points: [[W * 0.2, H * 0.62], [W * 0.5, H * 0.6], [W * 0.8, H * 0.62]] },
    ],
  }),
}, token)
const region = (label) => regions.find((r) => r.label === label)
const materials = await call('/materials', {}, token)
const bySlug = (slug) => materials.find((m) => m.slug === slug)
const variant = await call(`/projects/${proj.id}/variants`, { method: 'POST', ...json({ name: 'Design 1' }) }, token)
await call(`/variants/${variant.id}/assignments`, {
  method: 'PUT',
  ...json({
    version: await version(),
    assignments: [
      { region_id: region('wall').id, material_id: bySlug('panel-acp-sheet').id, options: {} },
      { region_id: region('custom_zone').id, material_id: bySlug('stone-slate-natural').id, options: {} },
      { region_id: region('parapet').id, material_id: bySlug('tile-brick-look').id, options: {} },
      { region_id: region('railing').id, material_id: bySlug('metal-railing-ms').id, options: {} },
      { region_id: region('pillar').id, material_id: bySlug('paint-exterior-premium').id, options: { colour_hex: '#B65C3A', colour_name: 'Terracotta' } },
    ],
  }),
}, token)
await call(`/projects/${proj.id}`, { method: 'PATCH', ...json({ version: await version(), storeys: 3, climate: 'coastal' }) }, token)
step(`project set up through the API (3 storeys, near the sea) for ${email}`)

// ---- the browser
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'chrome', headless: true })
const logs = []

async function session(name, contextOptions, tap) {
  const context = await browser.newContext(contextOptions)
  const page = await context.newPage()
  page.on('pageerror', (e) => logs.push(`${name} pageerror: ${e.message}`))
  page.on('response', (r) => r.status() >= 500 && logs.push(`${name} ${r.status()} ${new URL(r.url()).pathname}`))
  const click = (locator) => (tap ? locator.tap() : locator.click())
  const width = contextOptions.viewport.width
  const noSideways = async (what) => {
    const wide = await page.evaluate(() => document.documentElement.scrollWidth)
    if (wide > width + 1) throw new Error(`${name}: ${what} scrolls sideways (${wide}px > ${width}px)`)
    step(`${name}: ${what} fits (${wide}px)`)
  }
  const shot = (file, options = {}) => page.screenshot({ path: `${out}/${file}.png`, ...options })

  await page.goto(`${base}/login`)
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: 'Rao family house' }).click()
  await page.getByRole('button', { name: /5\. Choose materials/ }).waitFor()

  // ---- materials, with the advice
  await click(page.getByRole('button', { name: /5\. Choose materials/ }))
  await page.getByRole('list', { name: 'Parts of the house' }).waitFor()
  await page.getByText(/things to check in this design/).waitFor()
  await page.getByRole('region', { name: 'What to buy' }).waitFor()
  await page.waitForTimeout(600)
  console.log(name, 'overlay', await page.evaluate(() => [...document.querySelectorAll('svg [data-part]')].map((g) => { const m = g.querySelectorAll('path')[1]; return `${m.getAttribute('fill')}@${m.getAttribute('fill-opacity')} holes=${(m.getAttribute('d').match(/Z/g) || []).length - 1}` })))
  await noSideways('materials')
  await shot(`materials-${name}`)
  await page.getByRole('list', { name: 'Parts of the house' }).scrollIntoViewIfNeeded()
  await page.evaluate(() => window.scrollBy(0, -140))
  await page.waitForTimeout(150)
  await shot(`materials-${name}-parts`)
  await page.getByRole('region', { name: 'What to buy' }).scrollIntoViewIfNeeded()
  await page.waitForTimeout(150)
  await shot(`materials-${name}-what-to-buy`)
  await page.evaluate(() => window.scrollTo(0, 0))

  // the part under the pointer is highlighted on the photo
  if (!tap) {
    const row = page.locator('[data-part-row]').nth(1)
    await row.hover()
    await page.waitForTimeout(150)
    await shot(`materials-${name}-hover`)
  }

  // ---- the picker, on a part with a warning
  await click(page.getByRole('button', { name: /^Change material for .*Wall 1/ }))
  const picker = page.getByRole('region', { name: /^Materials for/ })
  await picker.waitFor()
  await page.waitForTimeout(500)
  await noSideways('picker')
  await shot(`guidance-${name}-picker`)
  await picker.getByRole('radio', { name: /Aluminium composite panel/ }).scrollIntoViewIfNeeded()
  await page.evaluate(() => window.scrollBy(0, 260))
  await page.waitForTimeout(150)
  await shot(`guidance-${name}-picker-reasons`)
  await click(picker.getByRole('radio', { name: /Exterior emulsion, premium/ }))
  await click(picker.getByRole('button', { name: 'Terracotta' }))
  await page.waitForTimeout(200)
  await page.evaluate(() => window.scrollBy(0, 200))
  await shot(`materials-${name}-picker-colour`)
  await click(picker.getByRole('button', { name: 'Close' }))

  // ---- the preview
  await click(page.getByRole('button', { name: /6\. Preview/ }))
  const make = page.getByRole('button', { name: /^(Make|Update) preview$/ })
  await make.waitFor()
  await page.waitForTimeout(400)
  await shot(`preview-${name}-before`)
  // a second session finds the preview already made: nothing to do then
  if (await make.isEnabled()) await click(make)
  await page.getByAltText('Preview').first().waitFor({ timeout: 90000 })
  await page.waitForTimeout(700)
  await noSideways('preview')
  await shot(`preview-${name}`, { fullPage: !tap })
  if (!tap) {
    await page.getByLabel('Compare your photo and the preview').fill('30')
    await shot(`preview-${name}-slider`)
    await page.getByText('Side by side', { exact: true }).click()
    await page.waitForTimeout(300)
    await shot(`preview-${name}-side-by-side`, { fullPage: true })
  }
  await context.close()
}

await session('desktop', { viewport: { width: 1440, height: 900 } }, false)
await session('phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, true)

console.log('browser messages:', logs.length ? logs : 'none')
await browser.close()
