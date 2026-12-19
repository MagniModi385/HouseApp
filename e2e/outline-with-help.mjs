// "Outline with help" in a real browser: click a window, draw a box around a door, accept, save.
// Needs the segmentation service: make segmenter. E2E_PHOTO is a house photo.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

mkdirSync('shots', { recursive: true })
const base = process.env.E2E_BASE ?? 'http://localhost:5173'
const photo = process.env.E2E_PHOTO
if (!photo) throw new Error('Set E2E_PHOTO to a house photo')
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1500, height: 1200 } })
const step = (s) => console.log('•', s)

const email = `assist${Date.now()}@example.com`
await page.goto(`${base}/register`)
await page.getByLabel('Your name').fill('Assist Tester')
await page.getByLabel('E-mail').fill(email)
await page.getByLabel('Password', { exact: true }).fill('correct horse battery')
await page.getByLabel('Confirm password').fill('correct horse battery')
await page.getByRole('button', { name: 'Create account' }).click()
await page.getByLabel('New project name').fill('Assist house')
await page.getByRole('button', { name: 'Create project' }).click()
await page.getByRole('link', { name: 'Assist house' }).click()
await page.getByRole('button', { name: /2\. Upload photos/ }).click()
await page.getByLabel('Choose photos').setInputFiles(photo)
await page.getByText(/^(Looks good|Usable, with notes)$/).first().waitFor({ timeout: 60000 })
await page.getByRole('button', { name: /3\. Outline the parts/ }).click()
await page.locator('canvas').first().waitFor()
await page.waitForTimeout(800)

// where a point of the photo is on the screen, measured now (the panels above the photo move it)
const where = async (fx, fy) => {
  const box = await page.locator('canvas').first().boundingBox()
  const info = await page.evaluate(() => {
    const s = window.Konva.stages[window.Konva.stages.length - 1]
    const img = s.find('Image')[0]
    return { scale: s.scaleX(), x: s.x(), y: s.y(), w: img.width(), h: img.height() }
  })
  return [box.x + info.x + fx * info.w * info.scale, box.y + info.y + fy * info.h * info.scale]
}
const info = await page.evaluate(() => {
  const img = window.Konva.stages[window.Konva.stages.length - 1].find('Image')[0]
  return { w: img.width(), h: img.height() }
})
console.log('photo', info.w, info.h)

const part = (name) => page.getByRole('group', { name: 'What do you want to outline?' }).getByRole('button', { name })
const helpButton = page.getByRole('button', { name: 'Outline with help' })
await helpButton.waitFor()
if (await helpButton.isDisabled()) throw new Error('Outline with help is disabled: is the segmentation service running?')

// the barred window in the middle of the white house (house_09: about 560, 410 of 1280 x 960)
await part('Window').click()
await helpButton.click() // outlining with help now, still for the window
const t0 = Date.now()
await page.mouse.click(...(await where(0.43, 0.43)))
await page.getByText(/Here is a suggested outline/).waitFor({ timeout: 40000 }).catch(async (e) => {
  await page.screenshot({ path: 'shots/assist-fail.png', fullPage: true })
  console.log('panel says:', (await page.getByRole('region', { name: 'Outline with help' }).innerText().catch(() => 'no panel')).replace(/\n+/g, ' | '))
  throw e
})
step(`click -> suggestion in ${((Date.now() - t0) / 1000).toFixed(1)}s`)
await page.screenshot({ path: 'shots/assist-click.png' })
await page.getByRole('button', { name: 'Use this outline' }).click()
step('accepted: an outline was added')

// a box around the door
await helpButton.click()
await part('Door').click() // choosing another part keeps the help on
await page.getByLabel('Draw a box around it').check()
const t1 = Date.now()
await page.mouse.click(...(await where(0.18, 0.38)))
await page.waitForTimeout(300) // a person is slower than the page re-rendering
await page.mouse.click(...(await where(0.23, 0.58)))
await page.getByText(/Here is a suggested outline/).waitFor({ timeout: 25000 }).catch(async (e) => {
  await page.screenshot({ path: 'shots/assist-fail-box.png', fullPage: true })
  console.log('panel says:', (await page.getByRole('region', { name: 'Outline with help' }).innerText().catch(() => 'no panel')).replace(/\n+/g, ' | '))
  throw e
})
step(`box -> suggestion in ${((Date.now() - t1) / 1000).toFixed(1)}s (the photo was already read)`)
await page.screenshot({ path: 'shots/assist-box.png' })
await page.getByRole('button', { name: 'Use this outline' }).click()

await page.getByRole('button', { name: 'Save' }).click()
await page.getByText('All changes saved', { exact: true }).waitFor()
step('saved')
const list = await page.getByRole('region', { name: 'What to do' }).innerText().catch(() => '')
console.log(list.replace(/\n+/g, ' | ').slice(0, 300))
await page.screenshot({ path: 'shots/assist-saved.png', fullPage: true })
await browser.close()
