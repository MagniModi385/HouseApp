// A step does not open until the one before it is complete: checked in a real browser.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

mkdirSync('shots', { recursive: true })
const base = process.env.E2E_BASE ?? 'http://localhost:5173'
const photo = process.env.E2E_PHOTO
if (!photo) throw new Error('Set E2E_PHOTO to a house photo (at least 720 x 1000 pixels)')
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1500, height: 1200 } })
const step = (s) => console.log('•', s)
const failures = []
const check = (ok, what) => {
  console.log(ok ? '  ok  ' : '  FAIL', what)
  if (!ok) failures.push(what)
}
const next = (label) => page.getByRole('button', { name: `Next: ${label}` })
const hint = () => page.locator('#step-hint')

await page.goto(`${base}/register`)
await page.getByLabel('Your name').fill('Gate Tester')
await page.getByLabel('E-mail').fill(`gates${Date.now()}@example.com`)
await page.getByLabel('Password', { exact: true }).fill('correct horse battery')
await page.getByLabel('Confirm password').fill('correct horse battery')
await page.getByRole('button', { name: 'Create account' }).click()
await page.getByLabel('New project name').fill('Gate house')
await page.getByRole('button', { name: 'Create project' }).click()
await page.getByRole('link', { name: 'Gate house' }).click()
await page.getByRole('heading', { name: 'Project details', level: 2 }).waitFor()
const url = page.url().split('?')[0]

step('a new project')
check(await next('Upload photos').isEnabled(), 'step 1 is complete by itself: Next is open')
check(await page.getByRole('button', { name: /3\. Outline the parts/ }).isDisabled(), 'the rail does not open step 3')
check(await page.getByRole('button', { name: /8\. Report/ }).isDisabled(), 'the rail does not open step 8')
await page.goto(`${url}?step=estimate`)
await page.getByRole('heading', { name: 'Upload photos', level: 2 }).waitFor({ timeout: 8000 })
check(true, 'an address for step 7 lands on step 2, the step that holds it back')

step('step 2 without a photo')
check(await next('Outline the parts').isDisabled(), 'Next is shut')
check(/add at least one photo/i.test(await hint().innerText()), `it says why: "${await hint().innerText()}"`)

await page.getByLabel('Choose photos').setInputFiles(photo)
await page.getByText(/^(Looks good|Usable, with notes)$/).first().waitFor({ timeout: 60000 })
await next('Outline the parts').waitFor()
check(await next('Outline the parts').isEnabled(), 'with a usable photo Next opens')

step('step 3: a window alone is not enough')
await next('Outline the parts').click()
await page.locator('canvas').first().waitFor()
await page.waitForTimeout(800)
const box = await page.locator('canvas').first().boundingBox()
const info = await page.evaluate(() => {
  const s = window.Konva.stages[window.Konva.stages.length - 1]
  return { scale: s.scaleX(), x: s.x(), y: s.y() }
})
const part = (name) => page.getByRole('group', { name: 'What do you want to outline?' }).getByRole('button', { name })
const at = (px, py) => [box.x + info.x + px * info.scale, box.y + info.y + py * info.scale]
check(await next('Measure').isDisabled(), 'before anything is drawn Next is shut')

await part('Window').click()
for (const [px, py] of [[300, 350], [450, 350], [450, 500], [300, 500]]) await page.mouse.click(...at(px, py))
await page.mouse.dblclick(...at(300, 500))
await page.getByText('Not saved yet').first().waitFor()
check(await next('Measure').isDisabled(), 'unsaved work keeps Next shut')
check(/not saved/i.test(await hint().innerText()), `and says so: "${await hint().innerText()}"`)
await page.getByRole('button', { name: 'Save', exact: true }).click()
await page.getByText('All changes saved', { exact: true }).first().waitFor()
await page.waitForTimeout(1200)
check(await next('Measure').isDisabled(), 'a saved window alone does not finish the step')
check(/outline at least one wall/i.test(await hint().innerText()), `it asks for a wall: "${await hint().innerText()}"`)

step('step 3: a wall finishes it')
await part('Wall').click()
for (const [px, py] of [[150, 200], [850, 200], [850, 900], [150, 900]]) await page.mouse.click(...at(px, py))
await page.getByRole('button', { name: 'Finish outline' }).click()
await page.getByRole('button', { name: 'Save', exact: true }).click()
await page.getByText('All changes saved', { exact: true }).first().waitFor()
await page.waitForTimeout(1500)
check(await next('Measure').isEnabled(), 'a saved wall opens Next')
await page.screenshot({ path: 'shots/gate-outline-done.png' })

step('step 4: a wall frame without a size is not finished')
await next('Measure').click()
await page.getByRole('heading', { name: 'Measure', level: 2 }).waitFor()
check(await next('Choose materials').isDisabled(), 'Next is shut until a wall has its size')
check(/type the .*width and height/i.test(await hint().innerText()), `it says what to do: "${await hint().innerText()}"`)
check((await page.getByRole('tab').count()) === 0, 'one screen, no tabs')
await page.getByLabel('Width (ft)').waitFor()
check(await page.getByLabel('Width (ft)').isVisible(), 'the one question is on screen: how big is the wall')
check(await page.getByRole('button', { name: /5\. Choose materials/ }).isDisabled(), 'the rail agrees')
await page.screenshot({ path: 'shots/gate-measure-todo.png' })

step('step 4: typing the size and saving opens the way on')
await page.getByLabel('Width (ft)').fill('26')
check(await next('Choose materials').isDisabled(), 'a size that is typed but not saved keeps Next shut')
await page.getByLabel('Height (ft)').fill('20')
await page.getByRole('button', { name: 'Save', exact: true }).click()
await page.getByText('All changes saved', { exact: true }).first().waitFor()
await page.waitForTimeout(1500)
check(await next('Choose materials').isEnabled(), 'a wall with its size opens Next')
check(await page.getByRole('button', { name: /5\. Choose materials/ }).isEnabled(), 'the rail agrees')

await browser.close()
if (failures.length) {
  console.log(`\n${failures.length} check(s) failed`)
  process.exit(1)
}
console.log('\nsteps in order: all checks passed')
