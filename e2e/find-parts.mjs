// "Find the parts for me" in a real browser, with the service FAKED in the page (page.route): no segmentation
// service is needed. A canned answer (a wall, 3 windows, 2 doors, a balcony marked "check", a gate, a parapet, a railing and
// a roof edge, the last two as open lines) is scaled to the
// size of the photo the app reports. Runs the whole flow on a desktop screen and then a 390 px phone.
// E2E_PHOTO is a house photo. Screenshots go to ../docs/screens/find-parts-*.png.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

mkdirSync('shots', { recursive: true })
const shots = process.env.E2E_SHOTS ?? '../docs/screens'
mkdirSync(shots, { recursive: true })
const base = process.env.E2E_BASE ?? 'http://localhost:5173'
const photo = process.env.E2E_PHOTO
if (!photo) throw new Error('Set E2E_PHOTO to a house photo')
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'chrome', headless: true })
const step = (s) => console.log('•', s)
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
  // on a phone the page is long and its bars are fixed: bring the part that matters to the middle of the screen
  const shot = async (name, region) => {
    if (phone && region) {
      await page.getByRole('region', { name: region }).evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await page.waitForTimeout(200)
    }
    await page.screenshot({ path: `${shots}/find-parts-${name}-${kind}.png` })
  }
  console.log(`\n== ${kind}`)

  // the service is faked: find_parts is on, and the answer takes a moment (so the progress can be seen)
  let size = null
  let mode = 'ok' // 'ok' | 'down'
  let delay = 0
  let asked = 0
  page.on('response', async (response) => {
    if (/\/projects\/[^/]+\/images$/.test(new URL(response.url()).pathname) && response.request().method() === 'GET') {
      const list = await response.json().catch(() => null)
      if (Array.isArray(list) && list[0]) size = { w: list[0].width, h: list[0].height }
    }
  })
  await page.route('**/segmentation/status', (route) =>
    route.fulfill({ json: { configured: true, available: true, find_parts: true } }),
  )
  await page.route('**/images/*/find-parts', async (route) => {
    asked += 1
    await new Promise((r) => setTimeout(r, delay))
    if (mode === 'down') {
      return route.fulfill({
        status: 503,
        json: { error_code: 'DETECTION_UNAVAILABLE', message: 'Automatic outlining is unavailable. Draw the parts by hand' },
      })
    }
    const { w, h } = size
    const box = (x0, y0, x1, y1) => [[x0 * w, y0 * h], [x1 * w, y0 * h], [x1 * w, y1 * h], [x0 * w, y1 * h]]
    const part = (label, points, extra = {}) => ({ label, points, score: 0.8, confidence: 'likely', note: null, ...extra })
    return route.fulfill({
      json: {
        parts: [
          part('wall', box(0.08, 0.18, 0.92, 0.88), { note: 'It includes the roof. Drag the top edge down to the eaves.' }),
          part('window', box(0.14, 0.4, 0.24, 0.55)),
          part('window', box(0.34, 0.4, 0.44, 0.55)),
          part('window', box(0.54, 0.4, 0.64, 0.55)),
          part('door', box(0.7, 0.5, 0.78, 0.86)),
          part('door', box(0.82, 0.5, 0.9, 0.86)),
          part('balcony', box(0.3, 0.6, 0.6, 0.68), { confidence: 'check', score: 0.4 }),
          part('gate', box(0.04, 0.7, 0.14, 0.9)),
          part('parapet', box(0.1, 0.16, 0.9, 0.2), { geometry_type: 'polygon' }),
          part('railing', [[0.3, 0.6], [0.45, 0.605], [0.6, 0.6]].map(([x, y]) => [x * w, y * h]), { geometry_type: 'polyline' }),
          part('roof_edge', [[0.08, 0.18], [0.5, 0.1], [0.92, 0.18]].map(([x, y]) => [x * w, y * h]), { geometry_type: 'polyline' }),
        ],
        seconds: 12.3,
        engine: 'owlv2+grounding-dino+mask2former+sam2.1',
      },
    })
  })

  const email = `findparts${kind}${Date.now()}@example.com`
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
  check(size !== null, `the photo is ${size?.w} x ${size?.h}`)

  const find = page.getByRole('button', { name: 'Find the parts for me' })
  await find.waitFor()
  const counts = () => page.getByText(/^Walls \d+, Windows \d+, Doors \d+(, [A-Za-z ]+ \d+)*$/).innerText()
  check((await counts()) === 'Walls 0, Windows 0, Doors 0', 'nothing is outlined yet')
  check(
    (await page.getByText('We look at your photo and suggest the parts we can see: walls, windows, doors, balconies, pillars, gates, railings, roof edges and parapets. You check them before they are used.').count()) === 1,
    'the line under the button is there',
  )
  const above = await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('Find the parts for me'))
    const g = document.querySelector('[role="group"][aria-label="What do you want to outline?"]')
    return Boolean(b.compareDocumentPosition(g) & Node.DOCUMENT_POSITION_FOLLOWING)
  })
  check(above, 'the button is above the part buttons')
  if (phone) check((await find.boundingBox()).height >= 44, 'the button is at least 44 px tall')
  await shot('button', 'Find the parts for me')

  // 1. the service is down: a calm notice, no toast, and Try again
  step('the service is down')
  mode = 'down'
  await find.click()
  await page.getByText('Finding parts is not available right now. You can outline them yourself, or try again.').waitFor()
  check((await page.getByRole('alert').count()) === 0, 'no alert or toast is thrown')
  check((await page.getByText(/DETECTION_UNAVAILABLE/).count()) === 0, 'no code is shown')
  check(await page.getByRole('group', { name: 'What do you want to outline?' }).isVisible(), 'the hand tools are still there')
  await shot('unavailable', 'Find the parts for me')

  // 2. try again: progress, then the card
  step('try again: progress')
  mode = 'ok'
  delay = 2500
  await page.getByRole('button', { name: 'Try again' }).click()
  await page.getByText(/Looking at your photo… this takes about 20 seconds/).waitFor()
  check(await find.isDisabled(), 'the button is disabled while it looks')
  check((await find.getAttribute('aria-busy')) === 'true', 'the button says it is busy')
  await shot('progress', 'Find the parts for me')

  const card = page.getByRole('region', { name: 'Parts we found' })
  await card.waitFor({ timeout: 15000 })
  check((await card.getByRole('heading', { name: 'We found 11 parts' }).count()) === 1, 'the card says: We found 11 parts')
  const groups = ['Wall', 'Windows (3)', 'Doors (2)', 'Gates (1)', 'Balconies (1)', 'Railings (1)', 'Roof edges (1)', 'Parapets (1)']
  for (const g of groups) {
    check((await card.getByRole('group', { name: g }).count()) === 1, `group ${g}`)
  }
  check(
    JSON.stringify(await card.getByRole('group').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))) === JSON.stringify(groups),
    'the groups come in the order: wall, windows, doors, gates, balconies, railings, roof edges, parapets',
  )
  for (const name of ['Gate', 'Railing', 'Roof edge', 'Parapet']) {
    check(await card.getByRole('checkbox', { name }).isChecked(), `${name} is ticked`)
  }
  check(await card.getByRole('checkbox', { name: 'Window 1' }).isChecked(), 'a likely part is ticked')
  check(!(await card.getByRole('checkbox', { name: /Balcony/ }).isChecked()), 'a "check this one" part is not ticked')
  check((await card.getByText('check this one').count()) === 1, 'one "check this one" badge')
  check((await card.getByText(/Drag the top edge down to the eaves/).count()) === 1, 'the wall hint is under the wall')
  check((await card.innerText()).search(/owlv2|sam2|score|confidence|detect|model/i) < 0, 'no engine name, score or tech words')
  const dashed = await page.evaluate(
    () => window.Konva.stages[window.Konva.stages.length - 1].find('Line').filter((l) => (l.dash() ?? []).length > 0).length,
  )
  check(dashed === 11, `11 dashed suggestions are drawn on the photo (${dashed})`)
  const open = await page.evaluate(
    () =>
      window.Konva.stages[window.Konva.stages.length - 1]
        .find('Line')
        .filter((l) => (l.dash() ?? []).length > 0 && !l.closed()).length,
  )
  check(open === 2, `the railing and the roof edge are open dashed lines (${open})`)
  check((await counts()) === 'Walls 0, Windows 0, Doors 0', 'nothing is added yet')
  check(await page.getByText('All changes saved', { exact: true }).isVisible(), 'and nothing is unsaved')
  await card.getByRole('checkbox', { name: 'Door 1' }).hover()
  await page.waitForTimeout(150)
  await shot('result', 'Parts we found')
  if (phone) {
    await page.locator('canvas').first().evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(200)
    await page.screenshot({ path: `${shots}/find-parts-result-photo-${kind}.png` })
  }

  // a click on the photo while the card is open adds nothing
  const stageBox = await page.locator('canvas').first().boundingBox()
  await page.mouse.click(stageBox.x + stageBox.width / 2, stageBox.y + stageBox.height / 2)
  check(await page.getByText('All changes saved', { exact: true }).isVisible(), 'a click on the photo adds nothing')
  if (phone) check((await page.evaluate(() => document.documentElement.scrollWidth)) <= 390, 'no sideways scroll on the phone')

  // 3. untick a window, add
  step('untick a window, add')
  await card.getByRole('checkbox', { name: 'Window 2' }).uncheck()
  await card.getByRole('button', { name: 'Add the ticked parts' }).click()
  await card.waitFor({ state: 'detached' })
  check((await counts()) === 'Walls 1, Windows 2, Doors 2, Gates 1, Railings 1, Roof edges 1, Parapets 1', 'the checklist counts the new kinds too')
  check(await page.getByText('Not saved yet', { exact: true }).isVisible(), 'the work is unsaved')
  check(await page.getByRole('button', { name: /^Next: / }).isDisabled(), 'Next stays shut until saved')
  await shot('added', 'What to do')
  // the added lines are outlines of their own kind in the list of outlines
  const outlinesList = page.getByRole('region', { name: 'Outlines' })
  for (const name of ['Railing', 'Roof edge', 'Gate', 'Parapet']) {
    check((await outlinesList.getByRole('button', { name, includeHidden: true }).count()) === 1, `an outline "${name}" was added`)
  }

  // 4. one Undo takes them all away
  step('undo')
  await page.getByRole('button', { name: 'Undo' }).click()
  check((await counts()) === 'Walls 0, Windows 0, Doors 0', 'one Undo removes every added part')
  check(await page.getByText('All changes saved', { exact: true }).isVisible(), 'and the work is as saved again')

  // 5. add again, save, Next opens
  step('add again, save')
  delay = 0
  await find.click()
  await card.waitFor()
  await card.getByRole('button', { name: 'Add the ticked parts' }).click()
  check((await counts()) === 'Walls 1, Windows 3, Doors 2, Gates 1, Railings 1, Roof edges 1, Parapets 1', 'all ten likely parts are added')

  // pressing it again adds nothing twice
  await find.click()
  await card.waitFor()
  await card.getByRole('button', { name: 'Add the ticked parts' }).click()
  check((await counts()) === 'Walls 1, Windows 3, Doors 2, Gates 1, Railings 1, Roof edges 1, Parapets 1', 'a second run adds nothing twice (lines too)')
  await page.getByText('Those parts are already outlined, so nothing new was added.').waitFor()

  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByText('All changes saved', { exact: true }).waitFor()
  const next = page.getByRole('button', { name: /^Next: / })
  await page.waitForTimeout(600)
  check(await next.isEnabled(), 'saved: Next opens')
  await shot('saved', 'What to do')

  check(asked === 4, `the service was asked 4 times (${asked})`)
  check(problems.length === 0, `no page errors ${problems.join(' | ')}`)
  await context.close()
}

try {
  await run('desktop')
  await run('phone')
  console.log('\nALL OK')
} catch (e) {
  console.log(String(e).slice(0, 600))
  process.exitCode = 1
} finally {
  await browser.close()
}
