import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

// Run against an already running dev server; snapshots are ignored by Git.
const base = process.env.MOTION_URL || 'http://127.0.0.1:5188'
mkdirSync('output/motion', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1050 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(base + '/motion.html')
  await page.waitForFunction(() => window.motionLab?.clip)
  assert.equal(await page.locator('#participant').inputValue(), 'Sub09')
  assert.equal(await page.locator('#stroke option').count(), 5)
  assert.equal(await page.locator('#participant option').count(), 2)
  await page.locator('#next').click()
  const next = await page.evaluate(() => motionLab.time)
  assert.ok(next > 0 && next < 0.02)
  await page.locator('#prev').click()
  assert.equal(await page.evaluate(() => motionLab.time), 0)
  await page.evaluate(() => motionLab.setTime(0.005))
  await page.locator('#next').click()
  assert.ok(Math.abs((await page.evaluate(() => motionLab.time)) - next) < 1e-6)
  await page.locator('#speed').selectOption('1')
  await page.locator('#play').click()
  await page.waitForFunction(() => motionLab.time > 0.4)
  await page.locator('#play').click()
  const paused = await page.evaluate(() => motionLab.time)
  await page.waitForTimeout(120)
  assert.equal(await page.evaluate(() => motionLab.time), paused)
  for (const n of [1, 2, 3, 46, 94]) {
    await page.locator('#stroke').selectOption(`sub09-clear-${String(n).padStart(3, '0')}`)
    await page.waitForFunction((n) => motionLab.clip?.stroke === n, n)
    for (const [name, t] of [
      ['ready', 0.35],
      ['prepare', 1.1],
      ['accelerate', 1.35],
      ['extend', 1.46],
      ['follow', 1.65],
      ['recover', 2.3],
    ]) {
      await page.evaluate((t) => motionLab.setTime(t), t)
      // Wait for decoded video frames, not merely currentTime being assigned.
      if (await page.locator('#video').getAttribute('src'))
        await page.waitForFunction(() => {
          const v = document.querySelector('video')
          return !v.seeking && v.readyState >= 2
        })
      await page.screenshot({ path: `output/motion/clear-${n}-${name}.png` })
    }
  }
  await page.locator('#participant').selectOption('Sub11')
  await page.waitForFunction(() => motionLab.clip?.participant === 'Sub11')
  await page.evaluate(() => motionLab.setTime(1.35))
  assert.equal(await page.locator('#video').getAttribute('src'), null)
  await page.screenshot({ path: 'output/motion/sub11-extend.png' })
  await page.locator('#participant').selectOption('Sub09')
  await page.locator('#stroke').selectOption('sub09-clear-001')
  await page.waitForFunction(() => motionLab.clip?.stroke === 1)
  await page.evaluate(() => motionLab.setTime(1.46))
  for (const view of ['front', 'side', 'rear', 'overhead']) {
    await page.locator(`[data-view=${view}]`).click()
    await page.screenshot({ path: `output/motion/view-${view}.png` })
  }
  await page.locator('#raw').check()
  await page.locator('#axes').check()
  await page.locator('#overlay').check()
  await page.locator('#joint').selectOption('15')
  assert.match(await page.locator('#position').textContent(), /-?\d\.\d{3}/)
  await page.locator('#camera').selectOption('side')
  if (await page.locator('#video').getAttribute('src')) {
    await page.waitForFunction(() => document.querySelector('video').readyState >= 2)
    await page.locator('#offset').fill('.1')
    await page.locator('#offset').dispatchEvent('change')
    const diff = await page.evaluate(
      () => document.querySelector('video').currentTime - motionLab.time,
    )
    assert.ok(Math.abs(diff - 0.1) < 0.04)
  }
  await page.setViewportSize({ width: 760, height: 1000 })
  await page.screenshot({ path: 'output/motion/narrow.png' })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  const info = await page.evaluate(() => ({
    renderer: motionLab.renderer.info.render,
    clip: motionLab.clip.id,
  }))
  writeFileSync(
    'output/motion/browser-check.json',
    JSON.stringify({ passed: true, errors, info }, null, 2),
  )
  console.log(
    'Motion Lab: loading, selection, playback, pause, stepping, video seeking, cameras, inspection and narrow layout passed.',
  )
} finally {
  await browser.close()
}
