import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  await page.addInitScript(() => {
    // Count actual Web Audio sources, without changing the audio signal.
    window.starts = 0
    for (const type of [OscillatorNode, AudioBufferSourceNode]) {
      const start = type.prototype.start
      type.prototype.start = function (...args) {
        window.starts++
        return start.apply(this, args)
      }
    }
  })
  await page.goto('http://127.0.0.1:5188')
  await page.waitForFunction(() => window.lab)
  await page.mouse.click(640, 360)
  await page.waitForFunction(() => document.pointerLockElement)
  const starts = () => page.evaluate(() => window.starts)
  const waitTicks = async (count) => {
    const now = await page.evaluate(() => lab.state().tick)
    await page.waitForFunction((end) => lab.state().tick >= end, now + count)
  }
  await waitTicks(480)
  assert.equal(await starts(), 0, 'fresh court should be quiet')
  await page.keyboard.down('d')
  await waitTicks(180)
  await page.keyboard.up('d')
  await waitTicks(480)
  const stopped = await starts()
  assert.ok(stopped > 0, 'movement should still produce steps')
  await waitTicks(480)
  const idle = await starts()
  console.log('Web Audio source starts during one second at rest:', idle - stopped)
  assert.equal(idle, stopped, 'feet at rest should not retrigger footsteps')
  await page.keyboard.press('r')
  await waitTicks(480)
  assert.equal(await starts(), stopped, 'reset should stay quiet')
} finally {
  await browser.close()
}
