import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'

const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.on('pageerror', (e) => { throw e })
  await page.clock.install({ time: new Date('2026-12-18T09:00:00Z') })
  await page.clock.pauseAt(new Date('2026-12-18T09:00:01Z'))
  await page.goto('http://127.0.0.1:5188')
  await page.clock.runFor(64)
  // On the first serve the landing circle is back-right, while the
  // player is already within reach of a comfortable overhead contact.
  await page.mouse.click(640, 450)
  await page.keyboard.press('Enter')
  await page.clock.runFor(528)
  await page.keyboard.down('s')
  await page.clock.runFor(32)
  await page.keyboard.down('d')
  await page.clock.runFor(432)
  const serve = await page.evaluate(() => {
    const { b, footwork, rally, pull } = lab.state()
    return { x: b.p.x, z: b.p.z, speed: b.u.length(), goal: footwork?.goal, turn: rally.turn, pull }
  })
  console.log('Opening serve with S + D', serve)
  assert.equal(serve.turn, 'you')
  assert.ok(serve.goal && Math.hypot(serve.x, serve.z - 3.85) < 0.25)
  assert.equal(serve.speed, 0)
  assert.equal(serve.pull, null)
  await page.keyboard.up('s')
  await page.keyboard.up('d')
  await page.keyboard.press('f')
  await page.locator('#close').click()
  await page.locator('#preset').selectOption('Rear corner')
  await page.clock.runFor(32)
  await page.keyboard.press('f')
  assert.ok(await page.locator('#moveAssist').isChecked())
  await page.locator('#feedRanges input').nth(2).fill('-12')
  await page.locator('#close').click()
  await page.mouse.click(640, 450)
  await page.waitForFunction(() => document.pointerLockElement != null, null, { polling: 5, timeout: 1500 })
  const inspect = () => page.evaluate(() => {
    const g = lab.state()
    return {
      x: g.b.p.x, z: g.b.p.z, speed: g.b.u.length(), goal: g.footwork?.goal,
      remaining: g.assist.cue - (g.tick - g.release) / 480,
      hits: g.hits.length, swing: g.pull, assist: lab.ui.moveAssist,
    }
  })
  const run = async () => {
    await page.keyboard.press('Enter')
    await page.clock.runFor(160)
    await page.keyboard.down('a')
    await page.clock.runFor(16)
    await page.keyboard.down('s')
    await page.clock.runFor(480)
    console.log('Running', await inspect())
    await page.clock.runFor(800)
    return inspect()
  }
  const at = await run()
  console.log('Braking complete', at)
  assert.ok(at.x < -2 && at.z > 5.8 && at.speed < 0.01)
  assert.equal(at.swing, null)
  assert.match(await page.locator('#stage').textContent(), /Feet set/)
  mkdirSync('output/playwright', { recursive: true })
  await page.screenshot({ path: 'output/playwright/movement-assisted.png' })
  await page.clock.runFor(Math.round(at.remaining * 1000))
  await page.keyboard.press('x')
  await page.clock.runFor(432)
  const hit = await inspect()
  console.log('After contact', hit)
  assert.equal(hit.hits, 1)
  assert.equal(hit.speed, 0)
  await page.keyboard.up('a')
  await page.keyboard.up('s')
  await page.keyboard.press('r')
  await page.keyboard.press('j')
  assert.equal(await page.locator('#moveAssist').isChecked(), false)
  const manual = await run()
  console.log('Assist disabled', manual)
  assert.ok(manual.z > at.z + 0.8 && manual.speed > 4)
} finally {
  await browser.close()
}
