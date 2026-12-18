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
  async function slide(direction) {
    for (let i = 0; i < 6; i++) {
      x += direction * 25
      y -= direction * 20
      await page.mouse.move(x, y)
      await page.clock.runFor(16)
    }
  }
  for (const direction of [-1, 1]) {
    await page.keyboard.press('r')
    await page.keyboard.press('Enter')
    await page.clock.runFor(960)
    if (direction === 1) await page.keyboard.down('x')
    else await page.mouse.down()
    await page.clock.runFor(256)
    await slide(direction)
    assert.ok(await page.evaluate(() => lab.state().pad.held && !lab.state().assist.stroke))
    await page.screenshot({ path: 'output/playwright/court-pad-held.png' })
    if (direction === 1) await page.keyboard.up('x')
    else await page.mouse.up()
    await page.clock.runFor(16)
    assert.equal(await page.evaluate(() => lab.state().assist.phase), 'swing')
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
  }
  await page.keyboard.press('v')
  await page.clock.runFor(1280)
  assert.ok(await page.evaluate(() => lab.state().pad.trail.length > 3))
  await page.keyboard.press('v')
  await page.keyboard.press('p')
  await page.keyboard.press('z')
  await page.clock.runFor(32)
  assert.deepEqual(await page.evaluate(() => lab.state().pad.cursor.toArray()), [0, 0, 0])
  await slide(-1)
  await page.keyboard.press('Enter')
  await page.clock.runFor(1312)
  await page.keyboard.press('x')
  await page.clock.runFor(2400)
  assert.equal(await page.evaluate(() => lab.state().result), 'In')
  // The first release commits the aim. The second must not start another swing.
  for (const mouseFirst of [true, false]) {
    await page.keyboard.press('r')
    await page.keyboard.down('x')
    await page.mouse.down()
    await page.keyboard.down('w')
    await page.clock.runFor(192)
    await page.keyboard.up('w')
    assert.ok(await page.evaluate(() => lab.state().pad.held && lab.state().b.p.z < 3.85))
    await page.mouse.move((x += 60), y)
    if (mouseFirst) await page.mouse.up()
    else await page.keyboard.up('x')
    await page.mouse.move((x -= 60), y)
    await page.clock.runFor(16)
    const commit = await page.evaluate(() => lab.state().assist.stroke?.target.x)
    assert.ok(Math.abs(commit - 0.96) < 0.01)
    await page.clock.runFor(400)
    if (mouseFirst) await page.keyboard.up('x')
    else await page.mouse.up()
    await page.clock.runFor(16)
    assert.ok(await page.evaluate(() => !lab.state().assist.stroke && !lab.state().pad.held))
  }
  await page.keyboard.press('r')
  await page.keyboard.down('x')
  await page.clock.runFor(48)
  await page.keyboard.press('p')
  await page.keyboard.up('x')
  await page.keyboard.press('p')
  await page.clock.runFor(32)
  assert.ok(await page.evaluate(() => !lab.state().assist.stroke && !lab.state().pad.held))
  await page.keyboard.press('b')
  await page.clock.runFor(64)
  assert.ok(await pad.isHidden())
} finally {
  await browser.close()
}
