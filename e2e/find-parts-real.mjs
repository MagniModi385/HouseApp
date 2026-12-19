// "Find the parts for me" against the REAL part finder (needs the segmentation service with its models loaded,
// for example the Mac set-up): register, upload, press the button, add what it found, check the checklist.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

mkdirSync('shots', { recursive: true })
const base = process.env.E2E_BASE ?? 'http://localhost:5173'
const photo = process.env.E2E_PHOTO
if (!photo) throw new Error('Set E2E_PHOTO to a house photo (at least 720 x 1000 pixels)')
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } })
// reaching the site through a free ngrok link shows a one-time "visit site" page to people; a script skips it with this header
if (process.env.E2E_NGROK) await page.setExtraHTTPHeaders({ 'ngrok-skip-browser-warning': '1' })
const step = (s) => console.log('•', s)

await page.goto(`${base}/register`)
await page.getByLabel('Your name').fill('Finder Tester')
await page.getByLabel('E-mail').fill(`finder${Date.now()}@example.com`)
await page.getByLabel('Password', { exact: true }).fill('correct horse battery')
await page.getByLabel('Confirm password').fill('correct horse battery')
await page.getByRole('button', { name: 'Create account' }).click()
await page.getByLabel('New project name').fill('Finder house')
await page.getByRole('button', { name: 'Create project' }).click()
await page.getByRole('link', { name: 'Finder house' }).click()
await page.getByRole('button', { name: /Next: Upload photos/ }).click()
await page.getByLabel('Choose photos').setInputFiles(photo)
await page.getByText(/^(Looks good|Usable, with notes)$/).first().waitFor({ timeout: 60000 })
await page.getByRole('button', { name: /Next: Outline the parts/ }).click()
await page.locator('canvas').first().waitFor()
step('step 3 open')

const button = page.getByRole('button', { name: 'Find the parts for me' })
await button.waitFor({ timeout: 60000 }) // it appears once the service says its finder is loaded
const started = Date.now()
await button.click()
await page.getByText(/We found \d+ parts?/).waitFor({ timeout: 180000 })
step(`the answer came after ${((Date.now() - started) / 1000).toFixed(0)} s: ${await page.getByText(/We found \d+ parts?/).innerText()}`)
await page.screenshot({ path: 'shots/find-parts-real-result.png' })
await page.getByRole('button', { name: 'Add the ticked parts' }).click()
await page.getByText('Not saved yet').first().waitFor()
step(`checklist: ${(await page.getByText(/^Walls \d+/).innerText()).trim()}`)
await page.getByRole('button', { name: 'Save', exact: true }).click()
await page.getByText('All changes saved', { exact: true }).first().waitFor()
await page.waitForTimeout(1500)
await page.screenshot({ path: 'shots/find-parts-real-added.png' })
const next = page.getByRole('button', { name: /Next: Measure/ })
step(`Next is ${(await next.isEnabled()) ? 'open' : 'shut'} after saving`)
await browser.close()
