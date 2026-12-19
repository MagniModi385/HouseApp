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
await page.getByLabel('Password', { exact: true }).fill('correct horse battery')
await page.getByLabel('Confirm password').fill('correct horse battery')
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

// sideways scroll is measured against 390, not innerWidth: mobile Chrome widens the layout viewport to fit wide content
const sideways = async (name) => {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - 390)
  console.log(`${name}: ${wide > 1 ? `SCROLLS SIDEWAYS by ${wide}px` : 'fits 390 px'}`)
  if (wide > 1) throw new Error(`${name} scrolls sideways by ${wide}px`)
}
await sideways('outline step')
await page.screenshot({ path: 'shots/shot-mobile-outline.png', fullPage: true })

const part = (name) => page.getByRole('group', { name: 'What do you want to outline?' }).getByRole('button', { name })

// tap around a part (slower than a double-tap) and finish it
const tapOutline = async (name, points) => {
  await part(name).tap() // choosing a part starts the drawing
  await page.locator('canvas').first().scrollIntoViewIfNeeded()
  const box = await page.locator('canvas').first().boundingBox()
  const info = await page.evaluate(() => {
    const s = window.Konva.stages.at(-1)
    return { scale: s.scaleX(), x: s.x(), y: s.y() }
  })
  for (const [px, py] of points) {
    await page.touchscreen.tap(box.x + info.x + px * info.scale, box.y + info.y + py * info.scale)
    await page.waitForTimeout(450)
  }
  await page.getByRole('button', { name: 'Finish outline' }).tap()
}
await tapOutline('Wall', [[150, 200], [850, 200], [850, 900], [150, 900]])
await tapOutline('Door', [[400, 700], [520, 700], [520, 940], [400, 940]])
await page.getByRole('region', { name: 'Selected outline' }).waitFor()
step('drew an outline with touch taps')
await page.getByRole('button', { name: 'Save' }).tap()
await page.getByText('All changes saved', { exact: true }).waitFor()
step('saved from the phone')
await page.screenshot({ path: 'shots/shot-mobile-done.png', fullPage: true })
await sideways('outline step after drawing')

// step 4 on the phone: the wall frame is made from the outline, only the size is asked for
await page.getByRole('button', { name: /4\. Measure/ }).tap()
await page.getByLabel('Width (ft)').waitFor()
await sideways('measure step')
await page.getByLabel('Width (ft)').fill('26')
await page.getByLabel('Height (ft)').fill('20')
await page.getByRole('button', { name: 'Save' }).tap()
await page.getByText('All changes saved', { exact: true }).waitFor()
await page.getByRole('region', { name: 'Measurements' }).getByText('Walls (1)').waitFor()
step('wall measured from the phone')
await sideways('measure step with a result')
await page.screenshot({ path: 'shots/shot-mobile-measure.png', fullPage: true })

console.log('errors:', logs.length ? logs : 'none')
await browser.close()
