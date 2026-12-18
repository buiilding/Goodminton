import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
mkdirSync('output/playwright', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.on('pageerror', (e) => {
    throw e
  })
  await page.goto('http://127.0.0.1:5188')
  await page.locator('#preset').selectOption('High lift')
  await page.locator('#mode').selectOption('manual')
  await page.waitForFunction(() => window.lab)
  const snap = async (name) => {
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    )
    await page.screenshot({ path: 'output/playwright/depth-' + name + '.png' })
  }
  await snap('idle')
  await page.keyboard.press('p')
  const advance = async (start, n) =>
    page.evaluate(
      ([start, n]) => {
        lab.advance(n, (j) => {
          const i = start + j
          return { feed: i === 0, dy: i < 90 ? -201 / 90 : i >= 650 && i < 688 ? 238 / 38 : 0 }
        })
      },
      [start, n],
    )
  let start = 0
  for (const end of [430, 608, 649, 671, 676]) {
    await advance(start, end - start)
    start = end
    if (end === 430) await page.waitForTimeout(320)
    await snap(end)
  }
  const before = await page.evaluate(() => JSON.stringify(lab.state()))
  await page.keyboard.press('g')
  await snap('off')
  assert.equal(await page.locator('#depth').isVisible(), false)
  assert.equal(await page.evaluate(() => JSON.stringify(lab.state())), before)
  await page.keyboard.press('g')
  await page.locator('#depth').waitFor({ state: 'visible' })
  await advance(start, 1500 - start)
  assert.equal(await page.evaluate(() => lab.state().result), 'In')
  await page.keyboard.press('r')
  await page.keyboard.press('p')
  await page.evaluate(() =>
    lab.advance(1200, (i) => ({
      feed: i === 0,
      dy: i < 90 ? -201 / 90 : i >= 610 && i < 648 ? 238 / 38 : 0,
    })),
  )
  await page.keyboard.press('p')
  await snap('miss')
  assert.equal(await page.evaluate(() => lab.state().result), 'Miss')
  const tip = await page.locator('#tip').textContent()
  assert.match(tip, /ahead.*above.*left/)
  console.log(tip)
} finally {
  await browser.close()
}
