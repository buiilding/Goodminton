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
  assert.equal(await page.locator('#mode').inputValue(), 'pad')
  await page.mouse.click(640, 450)
  await page.waitForFunction(() => document.pointerLockElement != null, null, {
    polling: 5,
    timeout: 1500,
  })
  mkdirSync('output/playwright', { recursive: true })
  let x = 640,
    y = 450
  const pad = page.locator('#pad')
  assert.ok(await pad.isVisible())
  // Use a fixed reference for displacement. Shuttle Cam follows the feet.
  await page.keyboard.press('c')
  await page.keyboard.press('c')
  await page.clock.runFor(32)
  const initial = await pad.boundingBox()
  await page.keyboard.down('a')
  await page.clock.runFor(800)
  await page.keyboard.up('a')
  await page.clock.runFor(320)
  const prompt = await page.locator('#practice').boundingBox()
  assert.ok((await pad.boundingBox()).x >= prompt.x + prompt.width)
  await page.keyboard.press('r')
  await page.keyboard.down('d')
  await page.clock.runFor(320)
  await page.keyboard.up('d')
  assert.ok((await pad.boundingBox()).x > initial.x + 20)
  await page.keyboard.press('c')
  async function slide(direction) {
    for (let i = 0; i < 6; i++) {
      x += direction * 25
      y -= direction * 20
      await page.mouse.move(x, y)
      await page.clock.runFor(16)
    }
  }
  await page.keyboard.press('r')
  for (const direction of [-1, 1]) {
    await page.keyboard.press('Enter')
    await page.clock.runFor(1184)
    await slide(direction)
    const cursor = await page.evaluate(() => {
      const { cursor, trail } = lab.state().pad
      return [cursor.x, cursor.y, trail.length]
    })
    console.log('Pad', cursor)
    await page.screenshot({ path: 'output/playwright/court-pad' + direction + '.png' })
    assert.ok(cursor[0] * direction > 0.99 && cursor[1] * direction > 0.99 && cursor[2] > 3)
    await page.clock.runFor(2304)
    const result = await page.evaluate(() => {
      const { result, s, pad, hits } = lab.state()
      return [result, s.p.x, -s.p.z, pad.trail.length, hits[0]?.kind]
    })
    console.log('Return', result)
    assert.equal(result[0], 'In')
    assert.ok(result[1] * direction > 1.9)
    assert.ok(direction === 1 ? result[2] > 5.5 : result[2] < 1.6)
    assert.equal(result[3], 0)
    assert.equal(result[4], 'Strings')
    assert.deepEqual(await page.evaluate(() => lab.state().pad.cursor.toArray()), [0, 0, 0])
  }
  // The replay starts before the second feed, while the first is still on screen.
  const release = await page.evaluate(() => lab.state().release)
  await page.keyboard.press('v')
  const start = await page.evaluate(() => lab.state().tick)
  const preRoll = Math.round(((release - start) * 1000) / 480)
  await page.clock.runFor(preRoll + 1280)
  assert.ok(await page.evaluate(() => lab.state().pad.trail.length > 3))
  await page.clock.runFor(480)
  assert.deepEqual(await page.evaluate(() => lab.state().pad.cursor.toArray()), [0, 0, 0])
  await page.keyboard.press('v')
  await page.keyboard.press('p')
  await page.keyboard.press('z')
  await page.clock.runFor(32)
  assert.deepEqual(await page.evaluate(() => lab.state().pad.cursor.toArray()), [0, 0, 0])
  await slide(-1)
  await page.keyboard.press('Enter')
  await page.clock.runFor(1184)
  await page.keyboard.press('x')
  await page.clock.runFor(2400)
  assert.equal(await page.evaluate(() => lab.state().result), 'In')
  // Start well before the stroke window and keep moving past its opening.
  await page.keyboard.press('r')
  await page.keyboard.press('Enter')
  await page.clock.runFor(912)
  await slide(1)
  assert.equal(await page.locator('#prompt').textContent(), 'Too early')
  assert.deepEqual(await page.evaluate(() => lab.state().pad.cursor.toArray()), [0, 0, 0])
  assert.equal(await page.evaluate(() => lab.state().pull), null)
  await page.clock.runFor(176)
  assert.notEqual(await page.locator('#prompt').textContent(), 'Too early')
  await slide(-1)
  await page.clock.runFor(2304)
  assert.equal(await page.evaluate(() => lab.state().result), 'In')
  assert.ok(await page.evaluate(() => lab.state().s.p.x < -2 && -lab.state().s.p.z < 1.5))
  // The same slide, starting moderately early, must carry through the
  // normal contact zone while the cork is still above it.
  await page.keyboard.press('r')
  await page.keyboard.press('Enter')
  await page.clock.runFor(1040)
  await slide(1)
  assert.equal(await page.evaluate(() => lab.state().assist.phase), 'swing')
  await page.clock.runFor(256)
  assert.equal(await page.evaluate(() => lab.state().assist.phase), 'follow')
  await page.clock.runFor(800)
  const miss = await page.evaluate(() => {
    const { release, closest, hits, result, pull, assist } = lab.state()
    return {
      release,
      time: closest.time,
      dy: closest.delta.y,
      delay: assist.cue - pull,
      hits: hits.length,
      result,
    }
  })
  console.log('Early pass', miss)
  assert.equal(miss.result, 'Miss')
  assert.equal(miss.hits, 0)
  assert.ok(miss.delay > 0.13 && miss.delay < 0.17 && miss.dy > 0.22 && miss.dy < 0.5)
  assert.equal(await page.locator('#prompt').textContent(), 'Early swing')
  await page.keyboard.press('v')
  await page.keyboard.press('k')
  const replayStart = await page.evaluate(() => lab.state().tick)
  await page.clock.runFor(Math.round(1000 * (miss.time + (miss.release - replayStart) / 480)))
  await page.screenshot({ path: 'output/playwright/early-pass.png' })
  await page.clock.runFor(96)
  await page.screenshot({ path: 'output/playwright/early-follow.png' })
  assert.equal(await page.evaluate(() => lab.state().assist.phase), 'follow')
  await page.keyboard.press('v')
  await page.keyboard.press('b')
  await page.clock.runFor(64)
  assert.ok(await pad.isHidden())
} finally {
  await browser.close()
}
