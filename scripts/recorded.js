import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const base = process.env.MOTION_URL || 'http://127.0.0.1:5188'
mkdirSync('output/recorded', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(base + '/?recorded')
  await page.waitForFunction(() => window.lab?.state().motion)
  await page.evaluate(() => {
    lab.command('KeyP')
    lab.ui.cam = 'Footwork'
    lab.ui.depth = false
  })
  assert.equal(await page.locator('#mode').inputValue(), 'recorded')
  await page.waitForFunction(() => document.querySelector('#motionClip').options.length === 6)
  for (const id of [
    'sub09-clear-001',
    'sub09-clear-002',
    'sub09-clear-003',
    'sub09-clear-046',
    'sub09-clear-094',
    'sub11-clear-001',
  ]) {
    await page.keyboard.press('f')
    await page.selectOption('#motionClip', id)
    await page.waitForFunction((id) => lab.state().motion?.id === id, id)
    await page.evaluate(() => {
      lab.command('KeyP')
      lab.advance(1, () => ({ hit: true }))
    })
    let last = 0
    for (const [name, ticks] of [
      ['entry', 100],
      ['prepare', 360],
      ['accelerate', 490],
      ['follow', 640],
      ['recovery', 860],
      ['ready', 1400],
    ]) {
      await page.evaluate((n) => lab.advance(n), ticks - last)
      last = ticks
      await page.waitForTimeout(60)
      await page.screenshot({ path: `output/recorded/${id}-${name}.png` })
    }
    assert.equal(await page.evaluate(() => lab.state().motion.active), false)
  }
  await page.evaluate(() => lab.advance(220, (i) => ({ hit: i === 0, x: 1 })))
  assert.ok(await page.evaluate(() => lab.state().b.p.x > 0.5))
  // Actual keyboard trigger, then a real input-tape replay.
  await page.evaluate(() => lab.advance(1300))
  await page.keyboard.press('p')
  await page.keyboard.press('x')
  await page.waitForFunction(() => lab.state().motion.active)
  await page.keyboard.press('p')
  await page.keyboard.press('v')
  await page.waitForTimeout(100)
  await page.keyboard.press('v')
  await page.selectOption('#mode', 'pad')
  await page.waitForFunction(() => !!lab.state().pad && !lab.state().motion)
  await page.screenshot({ path: 'output/recorded/procedural-restored.png' })
  assert.deepEqual(errors, [])
  console.log(
    'Recorded mode: six assets and rendered sequences, movement, keyboard swing, replay and procedural restoration passed',
  )
} finally {
  await browser.close()
}
