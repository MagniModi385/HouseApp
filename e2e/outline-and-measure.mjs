import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

mkdirSync('shots', { recursive: true })

const base = process.env.E2E_BASE ?? 'http://localhost:5173'
const photo = process.env.E2E_PHOTO
if (!photo) throw new Error('Set E2E_PHOTO to a house photo (at least 720 x 1000 pixels)')
const channel = process.env.E2E_CHANNEL ?? 'chrome'
const browser = await chromium.launch({ channel, headless: true })
const page = await browser.newPage({ viewport: { width: 1500, height: 1200 } })
const logs = []
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && logs.push(`${m.type()}: ${m.text()}`))
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`))
const step = (s) => console.log('•', s)
process.on('uncaughtException', async (e) => { console.log('FAILED:', String(e).slice(0, 300)); console.log('browser messages:', logs); await page.screenshot({ path: 'shots/shot-fail.png', fullPage: true }); await browser.close(); process.exit(1) })

const email = `e2e${Date.now()}@example.com`
await page.goto(`${base}/register`)
await page.getByLabel('Your name').fill('E2E Tester')
await page.getByLabel('E-mail').fill(email)
await page.getByLabel('Password', { exact: true }).fill('correct horse battery')
await page.getByLabel('Confirm password').fill('correct horse battery')
await page.getByRole('button', { name: 'Create account' }).click()
await page.getByLabel('New project name').fill('E2E house')
await page.getByRole('button', { name: 'Create project' }).click()
await page.getByRole('link', { name: 'E2E house' }).click()
step('project open')

await page.getByRole('button', { name: /2\. Upload photos/ }).click()
await page.getByLabel('Choose photos').setInputFiles(photo)
await page.getByText('Looks good').waitFor({ timeout: 30000 })
step('photo uploaded and accepted')
await page.screenshot({ path: 'shots/shot-upload.png' })

await page.getByRole('button', { name: /3\. Outline the parts/ }).click()
await page.locator('canvas').first().waitFor()
await page.waitForTimeout(800)
const box = await page.locator('canvas').first().boundingBox()
const info = await page.evaluate(() => {
  const K = window.Konva
  const s = K.stages[K.stages.length - 1]
  return { scale: s.scaleX(), x: s.x(), y: s.y(), w: s.width(), h: s.height() }
})
console.log('stage', info, 'box', box)
const part = (name) => page.getByRole('group', { name: 'What do you want to outline?' }).getByRole('button', { name })
const second = (name) => page.getByRole('group', { name: 'Other parts of the house' }).getByRole('button', { name })
const at = (px, py) => [box.x + info.x + px * info.scale, box.y + info.y + py * info.scale]

await part('Wall').click() // choosing a part starts the drawing
for (const [px, py] of [[150, 200], [850, 200], [850, 900], [150, 900]]) {
  const [sx, sy] = at(px, py)
  await page.mouse.click(sx, sy)
}
await page.getByRole('button', { name: 'Finish outline' }).click()
await part('Window').click()
for (const [px, py] of [[300, 350], [450, 350], [450, 500], [300, 500]]) {
  const [sx, sy] = at(px, py)
  await page.mouse.click(sx, sy)
}
await page.mouse.dblclick(...at(300, 500))
step('drew a wall and a window')

// the other parts of the brief: buttons in the second row (shapes by clicking round them, lines by clicking along them)
const draw = async (button, points) => {
  await button.click()
  for (const [px, py] of points) await page.mouse.click(...at(px, py))
  await page.getByRole('button', { name: 'Finish outline' }).click()
}
await draw(second('Gate'), [[650, 600], [780, 600], [780, 880], [650, 880]])
await draw(second('Pillar or column'), [[170, 300], [210, 300], [210, 880], [170, 880]])
await draw(second('Railing'), [[300, 700], [450, 700], [600, 700]])
await draw(second('Roof edge'), [[160, 210], [840, 210]])
const countsText = await page.getByText(/^Walls \d+, Windows/).innerText()
if (countsText !== 'Walls 1, Windows 1, Doors 0, Pillars 1, Gates 1, Railings 1, Roof edges 1') throw new Error(`checklist counts: ${countsText}`)
step('drew a gate, a pillar, a railing and a roof edge: ' + countsText)
await page.screenshot({ path: 'shots/shot-outlines.png' })
await page.getByRole('button', { name: 'Save' }).click()
await page.getByText('All changes saved', { exact: true }).waitFor()
step('outlines saved')

// drag a vertex of the window by 30 px: pick it in the (folded) list of outlines
await page.getByText('Outlines on this photo').click()
await page.getByRole('region', { name: 'Outlines' }).getByRole('button', { name: 'Window' }).click()
const handle = await page.evaluate(() => {
  const K = window.Konva
  const s = K.stages[K.stages.length - 1]
  const c = s.find('Circle').filter((c) => c.draggable())[0]
  const p = c.getAbsolutePosition()
  return { x: p.x, y: p.y, n: s.find('Circle').length }
})
console.log('handles', handle)
await page.mouse.move(box.x + handle.x, box.y + handle.y)
await page.mouse.down()
await page.mouse.move(box.x + handle.x + 30, box.y + handle.y + 20, { steps: 6 })
await page.mouse.up()
await page.getByText('Not saved yet', { exact: true }).waitFor()
step('dragged a vertex')
await page.getByRole('button', { name: 'Undo' }).click()
await page.getByText('All changes saved', { exact: true }).waitFor()
step('undo returned to the saved state')

await page.getByRole('button', { name: /4\. Measure/ }).click()
// the wall frame is made from the wall outline by itself: only the size is asked for
await page.getByLabel('Width (ft)').waitFor()
await page.waitForTimeout(500)
await page.getByLabel('Width (ft)').fill('26')
await page.getByLabel('Height (ft)').fill('20')
await page.getByRole('button', { name: 'Save' }).click()
await page.getByText('All changes saved', { exact: true }).waitFor()
await page.waitForTimeout(800)
step('wall saved with a scale')
await page.screenshot({ path: 'shots/shot-measure.png', fullPage: true })
const text = await page.getByRole('region', { name: 'Measurements' }).innerText()
for (const row of ['Walls (1)', 'Windows (1)', 'Gates (1)', 'Pillars (1)', 'Railings (1)', 'Roof edges (1)']) {
  if (!text.includes(row)) throw new Error(`the measurements lack the row ${row}`)
}
if (!/long/.test(text) || !/Surface to cover/.test(text)) throw new Error('the railing and roof edge rows should show a length and a surface')
step('the measure card has the rows for the new kinds')
console.log(text.replace(/\n+/g, ' | ').slice(0, 700))

console.log('browser messages:', logs.length ? logs : 'none')
await browser.close()
