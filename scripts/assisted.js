import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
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
  await page.locator('#preset').selectOption('High lift')
  await page.clock.runFor(64)
  await page.locator('#mode').selectOption('assisted')
  assert.equal(await page.locator('#mode').inputValue(), 'assisted')
  await page.mouse.click(640, 450)
  await page.waitForFunction(() => document.pointerLockElement != null, null, {
    polling: 5,
    timeout: 1500,
  })
  mkdirSync('output/playwright', { recursive: true })
  let x = 640,
    y = 450
  async function stroke(delta, button, start = 1200) {
    await page.keyboard.press('r')
    await page.keyboard.press('Enter')
    await page.clock.runFor(start - 112)
    if (button) await page.mouse.down({ button })
    await page.clock.runFor(112)
    if (button === 'left') await page.screenshot({ path: 'output/playwright/prepared.png' })
    const steps = Array.isArray(delta) ? delta : Array(7).fill(delta)
    for (const distance of steps) {
      x -= distance
      y -= distance
      await page.mouse.move(x, y)
      await page.clock.runFor(16)
    }
    await page.clock.runFor(160)
    if (button) await page.mouse.up({ button })
    await page.clock.runFor(2200)
    const shot = await page.evaluate(() => {
      const { hits, result, s, pull } = lab.state()
      return {
        result,
        kind: hits[0]?.kind,
        angle: hits[0]?.angle,
        exit: hits[0]?.exit,
        x: s.p.x,
        z: s.p.z,
        pull,
      }
    })
    console.log(button ?? delta, shot)
    assert.equal(shot.result, 'In')
    assert.equal(shot.kind, 'Strings')
    assert.ok(shot.x < -1.5)
    assert.match(await page.locator('#tip').textContent(), /m left.*past net/)
    return shot
  }
  const soft = await stroke(3)
  const hard = await stroke(19)
  const closed = await stroke(19, 'left')
  const open = await stroke(19, 'right')
  assert.ok(soft.z > -2 && hard.z < -5)
  assert.ok(closed.angle < 0 && open.angle > hard.angle + 8)
  const distances = Array(6).fill(3).concat(Array(6).fill(17))
  const slowStart = await stroke(distances)
  const fastStart = await stroke(distances.slice().reverse())
  assert.ok(Math.abs(slowStart.z - fastStart.z) < 0.35)
  await stroke(19, undefined, 1104)
  await stroke(19, undefined, 1344)
  await page.keyboard.press('b')
  await page.clock.runFor(32)
  assert.equal(await page.locator('#mode').inputValue(), 'manual')
  assert.equal(await page.evaluate(() => lab.state().assist), null)
} finally {
  await browser.close()
}
