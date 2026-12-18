import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome' })
const save = process.argv.includes('--video')
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  await page.clock.install({ time: new Date('2026-12-18T09:00:00Z') })
  await page.clock.pauseAt(new Date('2026-12-18T09:00:01Z'))
  page.on('pageerror', (e) => {
    throw e
  })
  await page.goto('http://127.0.0.1:5188')
  await page.locator('#preset').selectOption('High lift')
  await page.locator('#mode').selectOption('manual')
  await page.clock.runFor(64)
  await page.mouse.click(640, 450)
  await page.waitForFunction(() => document.pointerLockElement != null, null, {
    polling: 5,
    timeout: 1500,
  })
  let i = 0
  mkdirSync('output/playwright/stroke', { recursive: true })
  const frame = async () => {
    await page.clock.runFor(16)
    if (save && i++ % 2 === 0)
      await page.screenshot({
        path: 'output/playwright/stroke/' + String((i + 1) / 2).padStart(4, '0') + '.png',
      })
  }
  for (let j = 1; j <= 20; j++) {
    await page.mouse.move(640, 450 - j * 10)
    await frame()
  }
  for (let j = 0; j < 12; j++) await frame()
  console.log('preparation', await page.evaluate(() => lab.state().c.target.toArray()))
  await page.keyboard.press('Enter')
  for (let j = 0; j < 84; j++) await frame()
  for (let j = 1; j <= 5; j++) {
    await page.mouse.move(640, 250 + 47 * j)
    await frame()
  }
  for (let j = 0; j < 91; j++) await frame()
  const read = () =>
    page.evaluate(() => {
      const { hits, result, s, tick, release } = lab.state()
      return {
        hit: hits[0]?.kind,
        exit: hits[0]?.exit,
        time: hits[0]?.time,
        result,
        p: s?.p.toArray(),
        tick,
        release,
      }
    })
  const end = await read()
  console.log(end)
  if (save) await page.keyboard.press('t')
  await page.keyboard.press('v')
  await page.keyboard.press('c')
  for (let j = 0; j < (save ? 388 : 240); j++) await frame()
  if (save) {
    await page.keyboard.press('t')
    await page.keyboard.press('t')
  }
  const replay = await read()
  console.log('replay', replay)
  assert.deepEqual(replay.p, end.p)
  assert.equal(replay.time, end.time)
  assert.equal(replay.exit, end.exit)
  await page.keyboard.press('v')
  await page.keyboard.press('Backquote')
  const download = page.waitForEvent('download')
  await page.locator('#export').click()
  const file = 'output/playwright/overhead.json'
  await (await download).saveAs(file)
  await page.locator('#file').setInputFiles(file)
  await page.waitForFunction(() => document.getElementById('panel').hidden)
  await page.clock.runFor(3600)
  const restored = await read()
  assert.deepEqual(replay, restored)
  console.log('Imported replay verified')
  assert.equal(end.result, 'In')
  assert.equal(end.hit, 'Strings')
  assert.equal(await page.locator('#score').textContent(), '1 / 1')
} finally {
  await browser.close()
}
