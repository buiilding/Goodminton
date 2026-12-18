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
  await page.clock.runFor(64)
  assert.equal(await page.locator('#mode').inputValue(), 'assisted')
  await page.mouse.click(640, 450)
  await page.waitForFunction(() => document.pointerLockElement != null, null, {
    polling: 5,
    timeout: 1500,
  })
  mkdirSync('output/playwright', { recursive: true })
  let x = 640,
    y = 450
  async function stroke(delta, button) {
    await page.keyboard.press('r')
    await page.keyboard.press('Enter')
    await page.clock.runFor(1200)
    if (button) await page.mouse.down({ button })
    await page.clock.runFor(112)
    if (button === 'left') await page.screenshot({ path: 'output/playwright/prepared.png' })
    for (let i = 0; i < 7; i++) {
      x -= delta
      y -= delta
      await page.mouse.move(x, y)
      await page.clock.runFor(16)
    }
    await page.clock.runFor(80)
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
    assert.ok(shot.x < -0.4)
    return shot
  }
  const soft = await stroke(3)
  const hard = await stroke(19)
  const closed = await stroke(19, 'left')
  const open = await stroke(19, 'right')
  assert.ok(soft.z > -2 && hard.z < -5)
  assert.ok(closed.angle < 0 && open.angle > hard.angle + 8)
  await page.keyboard.press('b')
  await page.clock.runFor(32)
  assert.equal(await page.locator('#mode').inputValue(), 'manual')
  assert.equal(await page.evaluate(() => lab.state().assist), null)
} finally {
  await browser.close()
}
