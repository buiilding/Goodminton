import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.on('pageerror', (e) => {
    throw e
  })
  await page.clock.install({ time: new Date('2026-12-18T09:00:00Z') })
  await page.clock.pauseAt(new Date('2026-12-18T09:00:01Z'))
  await page.goto('http://127.0.0.1:5188')
  await page.clock.runFor(64)
  await page.locator('#mode').selectOption('assisted')
  await page.locator('#preset').selectOption('Net feed')
  await page.mouse.click(640, 450)
  await page.waitForFunction(() => document.pointerLockElement != null, null, {
    polling: 5,
    timeout: 1500,
  })
  await page.clock.runFor(32)
  assert.match(await page.locator('#prompt').textContent(), /forward/)
  await page.keyboard.down('w')
  await page.clock.runFor(576)
  await page.keyboard.up('w')
  await page.clock.runFor(512)
  mkdirSync('output/playwright', { recursive: true })
  let x = 640,
    y = 450
  async function stroke(dx, dy, frames = 8) {
    await page.keyboard.press('Enter')
    await page.clock.runFor(448)
    if (!dx && dy === 3) await page.screenshot({ path: 'output/playwright/net-stance.png' })
    for (let i = 0; i < frames; i++) {
      x += dx
      y -= dy
      await page.mouse.move(x, y)
      await page.clock.runFor(16)
    }
    await page.clock.runFor(2500)
    const result = await page.evaluate(() => {
      const { b, s, hits, result, assist } = lab.state()
      return { z: b.p.z, cue: assist.cue, x: s.p.x, depth: -s.p.z, hit: hits[0]?.kind, result }
    })
    console.log('Net swipe', dx, dy, result)
    return result
  }
  const straight = await stroke(0, 3)
  const left = await stroke(-2, 2)
  const right = await stroke(2, 2)
  const flick = await stroke(0, 25, 3)
  for (const shot of [straight, left, right, flick]) {
    assert.equal(shot.result, 'In')
    assert.equal(shot.hit, 'Strings')
  }
  assert.ok(Math.abs(straight.x) < 0.15)
  assert.ok(left.x < -2 && right.x > 2)
  for (const shot of [straight, left, right]) assert.ok(shot.depth > 0 && shot.depth < 1)
  assert.ok(flick.depth > 6.1)
} finally {
  await browser.close()
}
