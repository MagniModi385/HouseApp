// Screenshots of the home page (landing, signed-in home, empty state) and a check for sideways scroll.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const base = process.env.E2E_BASE ?? 'http://localhost:5173'
const photo = process.env.E2E_PHOTO
const out = '../docs/screens'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'chrome', headless: true })
const failures = []
const check = (ok, what) => {
  console.log(ok ? '  ok  ' : '  FAIL', what)
  if (!ok) failures.push(what)
}
// Lazy images load only near the screen: walk down the page so a full-page screenshot has them all.
const loadEverything = async (page) => {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      window.scrollTo(0, y)
      await new Promise((r) => setTimeout(r, 120))
    }
    window.scrollTo(0, 0)
  })
  await page.waitForFunction(() => [...document.images].filter((i) => i.offsetParent !== null).every((i) => i.complete))
}
const noSideScroll = async (page, what) => {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  check(over <= 0, `${what}: no sideways scroll (${over})`)
}

for (const [name, width, height] of [['1440', 1440, 900], ['390', 390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height } })
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { level: 1 }).waitFor()
  await loadEverything(page)
  await noSideScroll(page, `landing ${name}`)
  await page.screenshot({ path: `${out}/home-landing-${name}.png`, fullPage: true })
  await page.close()
}

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await page.goto(`${base}/register`, { waitUntil: 'domcontentloaded' })
await page.getByLabel('Your name').fill('Asha Menon')
await page.getByLabel('E-mail').fill(`home${Date.now()}@example.com`)
await page.getByLabel('Password', { exact: true }).fill('correct horse battery')
await page.getByLabel('Confirm password').fill('correct horse battery')
await page.getByRole('button', { name: 'Create account' }).click()
await page.getByLabel('New project name').waitFor()
check(await page.getByRole('button', { name: 'Create project' }).isVisible(), 'empty state keeps New project name and Create project')
await loadEverything(page)
await page.screenshot({ path: `${out}/home-empty-1440.png`, fullPage: true })
await page.setViewportSize({ width: 390, height: 844 })
await noSideScroll(page, 'empty state 390')
await loadEverything(page)
await page.screenshot({ path: `${out}/home-empty-390.png`, fullPage: true })
await page.setViewportSize({ width: 1440, height: 900 })

await page.getByLabel('New project name').fill('Menon house, Kochi')
await page.getByRole('button', { name: 'Create project' }).click()
await page.getByRole('link', { name: 'Menon house, Kochi' }).click()
await page.getByRole('heading', { name: 'Project details', level: 2 }).waitFor()
if (photo) {
  await page.getByRole('button', { name: /2\. Upload photos/ }).click()
  await page.getByLabel('Choose photos').setInputFiles(photo)
  await page.getByText(/^(Looks good|Usable, with notes)$/).first().waitFor({ timeout: 60000 })
}
await page.getByRole('link', { name: 'Rennovate' }).click()
const cont = page.getByRole('link', { name: 'Continue where you left off' })
await cont.waitFor()
await page.getByText(/steps done/).first().waitFor()
await page.waitForTimeout(800)
check(/step=/.test((await cont.getAttribute('href')) ?? ''), `Continue opens a step: ${await cont.getAttribute('href')}`)
await loadEverything(page)
await page.screenshot({ path: `${out}/home-dashboard-1440.png`, fullPage: true })
await page.setViewportSize({ width: 390, height: 844 })
await noSideScroll(page, 'dashboard 390')
await loadEverything(page)
await page.screenshot({ path: `${out}/home-dashboard-390.png`, fullPage: true })
await cont.click()
await page.getByRole('heading', { level: 2 }).first().waitFor()
console.log('  Continue landed on', page.url())

await browser.close()
if (failures.length) {
  console.log(`\n${failures.length} failed`)
  process.exit(1)
}
console.log('\nall ok')
