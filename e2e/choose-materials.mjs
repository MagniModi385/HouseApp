import { mkdirSync, writeFileSync } from 'node:fs'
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
page.on('response', (r) => r.status() >= 400 && logs.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`))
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
const usable = page.getByText(/^(Looks good|Usable, with notes)$/)
const delayed = page.getByText('Automatic check delayed')
await usable.or(delayed).first().waitFor({ timeout: 60000 })
for (let tries = 0; tries < 3 && (await delayed.count()) > 0; tries++) {
  step('the automatic check was delayed (rate limit): using "Check again"')
  await page.waitForTimeout(30000)
  await page.getByRole('button', { name: 'Check again' }).click()
  await usable.or(delayed).first().waitFor({ timeout: 60000 })
}
await usable.first().waitFor({ timeout: 5000 })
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
await page.getByText('Not saved yet').waitFor()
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
console.log(text.replace(/\n+/g, ' | ').slice(0, 700))


// ---- step 5: choose a material, read the shopping list, make a second design
await page.getByRole('button', { name: /5\. Choose materials/ }).click()
await page.getByRole('list', { name: 'Parts of the house' }).waitFor()
step('materials step open')
const rows = await page.getByRole('list', { name: 'Parts of the house' }).getByRole('listitem').allInnerTexts()
console.log(rows.map((r) => r.replace(/\n+/g, ' | ')))

await page.getByRole('button', { name: /^Choose material for/ }).first().click()
const picker = page.getByRole('region', { name: /^Materials for/ })
await picker.getByRole('radio', { name: /Exterior emulsion, premium/ }).check()
await picker.getByRole('button', { name: 'Terracotta' }).click()
await picker.getByRole('button', { name: 'Use this material' }).click()
await page.getByRole('region', { name: 'What to buy' }).waitFor({ timeout: 15000 })
step('material saved')
const list = await page.getByRole('region', { name: 'What to buy' }).innerText()
console.log(list.replace(/\n+/g, ' | ').slice(0, 600))
await page.screenshot({ path: 'shots/shot-materials.png', fullPage: true })

await page.getByRole('button', { name: 'Copy this design' }).click()
await page.getByRole('tab', { name: 'Design 1 copy' }).waitFor()
step('design copied and selected')
await page.getByRole('tab', { name: 'Design 1 copy', selected: true }).waitFor()
await page.getByRole('region', { name: 'What to buy' }).waitFor()


// ---- step 6: make the preview, look at it, flip the light
await page.getByRole('tab', { name: 'Design 1', exact: true }).click()
await page.getByRole('button', { name: /6\. Preview/ }).click()
await page.getByRole('button', { name: 'Make preview' }).click()
const after = page.getByAltText('Preview').first()
await after.waitFor({ timeout: 60000 })
step('preview made')
await page.waitForTimeout(500)
const src = await after.getAttribute('src')
const bytes = await (await page.request.get(src)).body()
writeFileSync('shots/preview.jpg', bytes)
console.log('preview bytes', bytes.length)
await page.screenshot({ path: 'shots/shot-preview.png', fullPage: true })
await page.getByText('Side by side', { exact: true }).click() // a segmented control now (radio buttons)
await page.getByText('Your photo', { exact: true }).first().waitFor()
await page.getByText('The right', { exact: true }).click() // "Light comes from" is a segmented control now
await page.getByRole('button', { name: 'Make preview' }).click()
await page.getByAltText('Preview').first().waitFor({ timeout: 60000 })
step('preview with the light from the right')
await page.screenshot({ path: 'shots/shot-preview-right.png', fullPage: true })

// ---- step 7: the estimate, an edited rate, the comparison
await page.getByRole('button', { name: /7\. Estimate/ }).click()
await page.getByRole('button', { name: 'Work out the estimate' }).click()
await page.getByText('Most likely total').waitFor({ timeout: 30000 })
step('estimate made')
const totalBefore = await page.getByText('Most likely total').locator('xpath=following-sibling::p[1]').innerText()
await page.getByLabel(/^Price per L for Exterior emulsion/).fill('600')
await page.waitForFunction((b) => document.querySelector('p.text-3xl')?.textContent !== b, totalBefore, { timeout: 30000 })
const totalAfter = await page.locator('p.text-3xl').innerText()
step(`edited a rate: ${totalBefore} -> ${totalAfter}`)
await page.screenshot({ path: 'shots/shot-estimate.png', fullPage: true })

// ---- step 8: the report
await page.getByRole('button', { name: /8\. Report/ }).click()
await page.getByRole('button', { name: 'Make a report' }).click()
const download = page.getByRole('button', { name: /^Download the report/ }).first()
await download.waitFor({ timeout: 120000 })
step('report made')
const [popup] = await Promise.all([page.context().waitForEvent('page'), download.click()])
const pdfUrl = popup.url() !== 'about:blank' ? popup.url() : await (async () => { await popup.waitForURL(/^http/); return popup.url() })()
const pdf = await (await page.request.get(pdfUrl)).body()
writeFileSync('shots/report.pdf', pdf)
console.log('report bytes', pdf.length, pdf.subarray(0, 5).toString())
await popup.close()

console.log('browser messages:', logs.length ? logs : 'none')
await browser.close()
