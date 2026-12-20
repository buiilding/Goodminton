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
  assert.equal(await page.locator('#preset').inputValue(), 'cpu')
  const snap = async (name) => page.screenshot({ path: 'output/playwright/rally-' + name + '.png' })
  const inspect = () =>
    page.evaluate(() => {
      const { tick, rally, result, cpu, b, assist, release } = lab.state()
      return {
        tick,
        shots: rally.shots,
        score: [rally.you, rally.cpu],
        result,
        cpu: cpu.b.p.toArray(),
        player: b.p.toArray(),
        remaining: assist.cue - (tick - release) / 480,
      }
    })
  await page.clock.runFor(64)
  await snap('ready')
  await page.keyboard.press('Enter')
  await page.clock.runFor(320)
  await snap('serve')
  await page.clock.runFor(512)
  await snap('receive')
  // Inspect the same instant from every angle without advancing the point.
  await page.keyboard.press('p')
  const paused = await inspect()
  const prediction = page.locator('#prediction')
  assert.ok(await prediction.isChecked())
  await page.keyboard.press('y')
  await page.clock.runFor(32)
  assert.equal(await prediction.isChecked(), false)
  assert.ok(await page.locator('#landing').isChecked())
  await page.keyboard.press('y')
  assert.ok(await prediction.isChecked())
  const label = page.locator('#cameraLabel')
  const track = page.locator('#tracking')
  const right = () => page.evaluate(() => lab.ui.playerRight)
  const inset = page.locator('#depth')
  assert.equal(await label.textContent(), 'Shoulder Cam')
  assert.ok((await inset.boundingBox()).x > 640)
  assert.equal(await track.getAttribute('aria-pressed'), 'false')
  assert.equal(await right(), false)
  await page.keyboard.press('Tab')
  await page.clock.runFor(32)
  assert.equal(await track.getAttribute('aria-pressed'), 'true')
  await snap('tracking')
  await page.keyboard.press('l')
  await page.clock.runFor(32)
  assert.equal(await right(), true)
  assert.ok((await inset.boundingBox()).x < 640)
  await snap('tracking-right')
  for (const name of ['Player Cam', 'Broadcast', 'Shuttle Cam', 'Shoulder Cam']) {
    await page.keyboard.press('c')
    await page.clock.runFor(32)
    assert.equal(await label.textContent(), name)
    assert.equal(await track.isVisible(), name === 'Shoulder Cam')
  }
  for (const name of ['Side', 'Overhead', 'Baseline', 'Follow']) {
    await page.keyboard.press('k')
    await page.clock.runFor(32)
    assert.equal(await page.locator('#studyLabel').textContent(), name)
  }
  await page.keyboard.press('c')
  await page.clock.runFor(32)
  assert.equal(await label.textContent(), 'Shoulder Cam')
  assert.equal(await track.getAttribute('aria-pressed'), 'true')
  assert.equal(await right(), true)
  await page.keyboard.press('Tab')
  await page.keyboard.press('l')
  await page.clock.runFor(32)
  assert.equal(await track.getAttribute('aria-pressed'), 'false')
  assert.equal(await right(), false)
  assert.deepEqual(await inspect(), paused)
  await page.keyboard.press('p')
  for (let i = 0; i < 3; i++) {
    const current = await inspect()
    console.log(current)
    assert.equal(current.shots, i * 2 + 1)
    await page.clock.runFor(Math.round(current.remaining * 1000))
    if (i === 0) await page.mouse.move(690, 435, { steps: 3 })
    else await page.keyboard.press('x')
    await page.clock.runFor(384)
    assert.equal((await inspect()).shots, i * 2 + 2)
    await page.clock.runFor(496)
    if (!i) await snap('return')
    await page.clock.runFor(592)
  }
  await page.clock.runFor(2000)
  const end = await inspect()
  console.log(end)
  assert.equal(end.shots, 7)
  assert.deepEqual(end.score, [0, 1])
  await snap('point')
  await page.keyboard.press('v')
  await page.clock.runFor(1400)
  assert.equal((await inspect()).shots, 2)
  await page.keyboard.press('v')
  await page.keyboard.press('Enter')
  await page.clock.runFor(2000)
  assert.deepEqual((await inspect()).score, [0, 2])
  await page.keyboard.press('r')
  await page.clock.runFor(64)
  assert.deepEqual((await inspect()).score, [0, 0])
  await page.keyboard.press('Enter')
  await page.clock.runFor(1088)
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(690 - i * 25, 435 + i * 20)
    await page.clock.runFor(16)
  }
  await page.clock.runFor(2400)
  const win = await inspect()
  console.log(win)
  assert.deepEqual(win.score, [1, 0])
  assert.equal(win.shots, 2)
  await snap('win')
  await page.evaluate(() => document.exitPointerLock())
  await page.locator('#preset').selectOption('High lift')
  await page.clock.runFor(64)
  assert.equal(await page.evaluate(() => !!lab.state().cpu), false)
  assert.equal(await page.locator('#score').textContent(), '0 / 0')
  assert.equal(await page.locator('#exit').textContent(), '–')
  assert.equal(
    await page
      .locator('#scoreLabel')
      .innerText()
      .then((t) => t.toLowerCase()),
    'contacts',
  )
  await page.keyboard.press('f')
  await page.clock.runFor(64)
  const marker = page.locator('#landing')
  assert.equal(await marker.isChecked(), true)
  await marker.uncheck()
  assert.equal(await page.evaluate(() => lab.ui.landing), false)
  await marker.check()
  assert.equal(await page.evaluate(() => lab.ui.landing), true)
} finally {
  await browser.close()
}
