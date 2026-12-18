import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

mkdirSync('shots', { recursive: true })

const base = process.env.E2E_BASE ?? 'http://localhost:5173'
const photo = process.env.E2E_PHOTO
if (!photo) throw new Error('Set E2E_PHOTO to a house photo (at least 720 x 1000 pixels)')
const channel = process.env.E2E_CHANNEL ?? 'chrome'
const browser = await chromium.launch({ channel, headless: true })
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
})
const page = await context.newPage()
const logs = []
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`))
process.on('uncaughtException', async (e) => {
  console.log('FAILED:', String(e).slice(0, 400))
  await page.screenshot({ path: 'shots/shot-mobile-fail.png', fullPage: true })
  await browser.close()
  process.exit(1)
})
const step = (s) => console.log('•', s)

await page.goto(`${base}/register`)
await page.getByLabel('Your name').fill('Phone Tester')
await page.getByLabel('E-mail').fill(`phone${Date.now()}@example.com`)
await page.getByLabel('Password').fill('correct horse battery')
await page.getByRole('button', { name: 'Create account' }).tap()
await page.getByLabel('New project name').fill('Phone house')
await page.getByRole('button', { name: 'Create project' }).tap()
await page.getByRole('link', { name: 'Phone house' }).tap()
await page.getByRole('button', { name: /2\. Upload photos/ }).tap()
await page.getByLabel('Choose photos').setInputFiles(photo)
await page.getByText('Looks good').waitFor({ timeout: 30000 })
step('photo uploaded on a phone-sized screen')
await page.getByRole('button', { name: /3\. Outline the parts/ }).tap()
await page.locator('canvas').first().waitFor()
await page.waitForTimeout(800)

const overflow = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  innerWidth: window.innerWidth,
}))
console.log('page width', overflow)
await page.screenshot({ path: 'shots/shot-mobile-outline.png', fullPage: true })

await page.getByLabel('Part to outline').selectOption('door')
await page.getByRole('button', { name: 'Draw' }).tap()
await page.locator('canvas').first().scrollIntoViewIfNeeded()
await page.evaluate(() => window.scrollBy(0, 200))
const box = await page.locator('canvas').first().boundingBox()
console.log('canvas box now', box)
const info = await page.evaluate(() => {
  const s = window.Konva.stages.at(-1)
  return { scale: s.scaleX(), x: s.x(), y: s.y() }
})
const at = (px, py) => [box.x + info.x + px * info.scale, box.y + info.y + py * info.scale]
for (const [px, py] of [[400, 700], [520, 700], [520, 940], [400, 940]]) {
  const [sx, sy] = at(px, py)
  await page.touchscreen.tap(sx, sy)
  await page.waitForTimeout(450) // slower than a double-tap
}
await page.getByRole('button', { name: 'Finish outline' }).tap()
await page.getByRole('button', { name: 'Door' }).waitFor()
step('drew an outline with touch taps')
await page.getByRole('button', { name: 'Save' }).tap()
await page.getByText('Saved', { exact: true }).waitFor()
step('saved from the phone')
await page.screenshot({ path: 'shots/shot-mobile-done.png', fullPage: true })
console.log('errors:', logs.length ? logs : 'none')
await browser.close()
