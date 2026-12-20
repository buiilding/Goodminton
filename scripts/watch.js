import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.on('pageerror', (error) => {
    throw error
  })
  await page.clock.install({ time: new Date('2026-12-18T09:00:00Z') })
  await page.clock.pauseAt(new Date('2026-12-18T09:00:01Z'))
  await page.goto('http://127.0.0.1:5188')
  const preset = page.locator('#preset')
  const run = (ms) => page.clock.runFor(ms)
  const read = () =>
    page.evaluate(() => {
      const { tick, rally, result } = lab.state()
      return { tick, shots: rally.shots, score: [rally.you, rally.cpu], result, cam: lab.ui.cam }
    })
  await preset.selectOption('watch')
  await run(1600)
  const game = await read()
  assert.ok(game.shots >= 2)
  assert.equal(game.cam, 'Broadcast')
  for (const id of ['pad', 'mode', 'meter', 'depth'])
    assert.ok(await page.locator('#' + id).isHidden())
  assert.equal(await page.locator('#scoreLabel').textContent(), 'Orange · Blue')
  mkdirSync('output/playwright', { recursive: true })
  await page.screenshot({ path: 'output/playwright/watch.png' })
  await page.mouse.click(640, 400)
  await run(160)
  assert.deepEqual(await read(), game)
  assert.equal(await page.evaluate(() => !!document.pointerLockElement), false)
  await page.keyboard.press('p')
  // Fast-forward the simulation to the end of the point, then let the UI
  // handle the break and start of the next serve.
  await page.evaluate(() => {
    for (let i = 0; i < 160 && !lab.state().result; i++) lab.advance(96)
  })
  await run(48)
  const end = await read()
  console.log('Point', end)
  assert.ok(end.result && end.score[0] + end.score[1] === 1)
  await page.keyboard.press('v')
  await run(600)
  assert.ok((await read()).tick < end.tick)
  await page.keyboard.press('v')
  await page.keyboard.press('p')
  await run(2448)
  const next = await read()
  assert.equal(next.result, null)
  assert.equal(next.shots, 1)
  assert.deepEqual(next.score, end.score)
  await page.keyboard.press('r')
  await run(416)
  assert.deepEqual((await read()).score, [0, 0])
  assert.equal((await read()).shots, 1)
  await preset.selectOption('cpu')
  await run(48)
  assert.ok(await page.locator('#mode').isVisible())
  assert.equal((await read()).cam, 'Shoulder Cam')
  assert.equal((await read()).shots, 0)
  await preset.selectOption('watch')
  await run(96)
  await preset.selectOption('High lift')
  await run(48)
  assert.ok(await page.locator('#pad').isVisible())
  assert.equal(await page.locator('#activity').textContent(), 'Practice')
} finally {
  await browser.close()
}
