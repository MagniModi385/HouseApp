// Screenshots of the parts work (docs/screens/parts-*.png): the part buttons, the "Find the parts" card with the new
// groups, and the "What we measured" card with the new rows. The finder is FAKED in the page (page.route), the rest is
// the real app. Desktop 1440 px and phone 390 px. E2E_PHOTO is a house photo.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const shots = process.env.E2E_SHOTS ?? '../docs/screens'
mkdirSync(shots, { recursive: true })
const base = process.env.E2E_BASE ?? 'http://localhost:5173'
const photo = process.env.E2E_PHOTO
if (!photo) throw new Error('Set E2E_PHOTO to a house photo')
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'chrome', headless: true })
const check = (ok, what) => {
  if (!ok) throw new Error(`FAILED: ${what}`)
  console.log('  ok:', what)
}

async function run(kind) {
  const phone = kind === 'phone'
  const context = await browser.newContext(
    phone
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
      : { viewport: { width: 1440, height: 1100 } },
  )
  const page = await context.newPage()
  const problems = []
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))
  const shot = async (name, region) => {
    const target = page.getByRole('region', { name: region }).first()
    await target.evaluate((el, centre) => el.scrollIntoView({ block: centre ? 'center' : 'nearest' }), phone)
    await page.waitForTimeout(250)
    await page.screenshot({ path: `${shots}/parts-${name}-${kind}.png`, fullPage: false })
  }
  console.log(`\n== ${kind}`)

  let size = null
  page.on('response', async (response) => {
    if (/\/projects\/[^/]+\/images$/.test(new URL(response.url()).pathname) && response.request().method() === 'GET') {
      const list = await response.json().catch(() => null)
      if (Array.isArray(list) && list[0]) size = { w: list[0].width, h: list[0].height }
    }
  })
  await page.route('**/segmentation/status', (route) =>
    route.fulfill({ json: { configured: true, available: true, find_parts: true } }),
  )
  await page.route('**/images/*/find-parts', (route) => {
    const { w, h } = size
    const box = (x0, y0, x1, y1) => [[x0 * w, y0 * h], [x1 * w, y0 * h], [x1 * w, y1 * h], [x0 * w, y1 * h]]
    const line = (pts) => pts.map(([x, y]) => [x * w, y * h])
    const part = (label, points, extra = {}) => ({ label, points, score: 0.8, confidence: 'likely', note: null, ...extra })
    return route.fulfill({
      json: {
        parts: [
          part('wall', box(0.08, 0.18, 0.92, 0.88), { note: 'It includes the roof. Drag the top edge down to the eaves.' }),
          part('window', box(0.14, 0.4, 0.24, 0.55)),
          part('window', box(0.34, 0.4, 0.44, 0.55)),
          part('door', box(0.7, 0.5, 0.78, 0.86)),
          part('gate', box(0.04, 0.7, 0.14, 0.9), { confidence: 'check', note: 'Check the edges of the gate.' }),
          part('balcony', box(0.3, 0.6, 0.6, 0.68)),
          part('pillar', box(0.1, 0.45, 0.13, 0.86)),
          part('pillar', box(0.86, 0.45, 0.89, 0.86)),
          part('railing', line([[0.3, 0.6], [0.45, 0.605], [0.6, 0.6]]), { geometry_type: 'polyline' }),
          part('roof_edge', line([[0.08, 0.2], [0.5, 0.19], [0.92, 0.2]]), { geometry_type: 'polyline' }),
          part('parapet', box(0.1, 0.16, 0.9, 0.2)),
        ],
        seconds: 12.3,
        engine: 'x',
      },
    })
  })

  const email = `partsshots${kind}${Date.now()}@example.com`
  await page.goto(`${base}/register`)
  await page.getByLabel('Your name').fill('Parts Tester')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Password', { exact: true }).fill('correct horse battery')
  await page.getByLabel('Confirm password').fill('correct horse battery')
  await page.getByRole('button', { name: 'Create account' }).click()
  await page.getByLabel('New project name').fill('Parts house')
  await page.getByRole('button', { name: 'Create project' }).click()
  await page.getByRole('link', { name: 'Parts house' }).click()
  await page.getByRole('button', { name: /2\. Upload photos/ }).click()
  await page.getByLabel('Choose photos').setInputFiles(photo)
  await page.getByText(/^(Looks good|Usable, with notes)$/).first().waitFor({ timeout: 60000 })
  await page.getByRole('button', { name: /3\. Outline the parts/ }).click()
  await page.locator('canvas').first().waitFor()
  await page.waitForTimeout(800)

  // 1. the part buttons
  const buttons = page.getByRole('region', { name: 'What to outline' })
  const names = await buttons.getByRole('button').allInnerTexts()
  check(
    JSON.stringify(names.slice(0, 9)) ===
      JSON.stringify(['Wall', 'Window', 'Door', 'Balcony', 'Pillar or column', 'Gate', 'Railing', 'Roof edge', 'Parapet']),
    `nine visible part buttons (${names.slice(0, 9).join(', ')})`,
  )
  if (phone) {
    const small = await buttons.getByRole('button').evaluateAll((els) => Math.min(...els.map((e) => e.getBoundingClientRect().height)))
    check(small >= 44, `every button is at least 44 px tall (${small})`)
    check((await page.evaluate(() => document.documentElement.scrollWidth)) <= 390, 'no sideways scroll on the phone')
  }
  await page.getByRole('button', { name: 'Railing' }).click()
  await shot('buttons', 'What to outline')
  await page.getByRole('button', { name: 'Cancel' }).click()

  // 2. the result card
  await page.getByRole('button', { name: 'Find the parts for me' }).click()
  const card = page.getByRole('region', { name: 'Parts we found' })
  await card.waitFor({ timeout: 15000 })
  await card.getByRole('checkbox', { name: 'Railing' }).hover()
  await shot('found', 'Parts we found')
  if (phone) {
    await page.locator('canvas').first().evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(250)
    await page.screenshot({ path: `${shots}/parts-found-photo-${kind}.png` })
  }
  await card.getByRole('checkbox', { name: /^Gate/ }).check()
  await card.getByRole('button', { name: 'Add the ticked parts' }).click()
  await card.waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByText('All changes saved', { exact: true }).waitFor()
  await shot('added', 'What to do')

  // 3. the measure card
  await page.getByRole('button', { name: /4\. Measure/ }).click()
  await page.getByLabel('Width (ft)').waitFor()
  await page.waitForTimeout(500)
  await page.getByLabel('Width (ft)').fill('26')
  await page.getByLabel('Height (ft)').fill('20')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByText('All changes saved', { exact: true }).waitFor()
  await page.waitForTimeout(1000)
  const text = await page.getByRole('region', { name: 'Measurements' }).innerText()
  for (const row of ['Walls (1)', 'Windows (2)', 'Gates (1)', 'Balconies (1)', 'Pillars (2)', 'Railings (1)', 'Roof edges (1)', 'Parapets (1)']) {
    check(text.includes(row), `the measure card has ${row}`)
  }
  check(/long/.test(text) && /Surface to cover/.test(text), 'a railing shows its length and its surface')
  await shot('measured', 'Measurements')
  console.log(text.replace(/\n+/g, ' | ').slice(0, 900))
  check(problems.length === 0, `no page errors ${problems.join(' | ')}`)
  await context.close()
}

try {
  await run('desktop')
  await run('phone')
  console.log('\nALL OK')
} catch (e) {
  console.log(String(e).slice(0, 800))
  process.exitCode = 1
} finally {
  await browser.close()
}
