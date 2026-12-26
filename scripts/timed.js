import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

mkdirSync('output/timed', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('http://127.0.0.1:5188/?timed')
  await page.waitForFunction(() => window.lab?.state().motion?.timingControlled)
  assert.equal(await page.locator('#mode').inputValue(), 'timed')
  await page.evaluate(() => {
    lab.command('KeyP')
    lab.ui.cam = 'Footwork'
    lab.ui.depth = false
  })
  for (const id of ['sub09-clear-001', 'sub11-clear-001']) {
    await page.keyboard.press('f')
    await page.selectOption('#motionClip', id)
    await page.waitForFunction((id) => lab.state().motion?.id === id, id)
    await page.evaluate(() => {
      lab.command('KeyP')
      lab.advance(1, () => ({ feed: lab.ui.feed }))
    })
    let last = 0
    for (const [name, ticks] of [['prepare', 220], ['loaded', 510], ['swing', 620], ['contact', 685], ['follow', 800], ['ready', 1350]]) {
      await page.evaluate(({ last, ticks }) => {
        lab.advance(ticks - last, (i) => last + i === 544 ? { dy: -45 } : {})
      }, { last, ticks })
      last = ticks
      await page.waitForTimeout(60)
      await page.screenshot({ path: `output/timed/${id}-${name}.png` })
      if (name === 'loaded') assert.ok(await page.evaluate(() => !lab.state().motion.committed))
    }
    assert.equal(await page.evaluate(() => lab.state().motion.phase), 'ready')
  }
  // A real pointer-lock mouse gesture, without X, releases the prepared motion.
  await page.selectOption('#mode', 'timed')
  await page.waitForFunction(() => lab.state().motion?.timingControlled)
  await page.mouse.click(700, 420)
  await page.waitForFunction(() => document.pointerLockElement != null)
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => lab.state().motion.phase === 'loaded')
  await page.mouse.move(700, 350, { steps: 6 })
  await page.waitForFunction(() => lab.state().motion.committed)
  assert.ok(await page.evaluate(() => lab.state().pull != null && lab.state().assist.stroke == null))
  await page.keyboard.press('p')
  await page.screenshot({ path: 'output/timed/mouse-trigger.png' })
  await page.keyboard.press('v')
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Replay'))
  await page.keyboard.press('v')
  await page.keyboard.press('f')
  assert.ok(await page.locator('#timedInstructions').isVisible())
  assert.equal(await page.locator('#moveAssist').isDisabled(), false)
  await page.screenshot({ path: 'output/timed/settings.png' })
  await page.keyboard.press('Escape')
  await page.selectOption('#mode', 'pad')
  assert.ok(await page.evaluate(() => lab.state().pad && !lab.state().motion))
  assert.deepEqual(errors, [])
  console.log('Timed Court pad: preparation, 2 experts rendered, actual mouse gesture, replay and procedural fallback passed')
} finally {
  await browser.close()
}
