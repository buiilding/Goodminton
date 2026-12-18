import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
mkdirSync('output/playwright', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
  page.on('pageerror', (e) => {
    throw e
  })
  page.on('console', (e) => {
    if (e.type() === 'error') console.log(e.text())
  })
  await page.goto('http://127.0.0.1:5188')
  await page.locator('#preset').selectOption('High lift')
  await page.locator('#mode').selectOption('manual')
  await page.waitForFunction(() => window.lab)
  await page.waitForTimeout(450)
  const snap = async (name) => {
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    )
    await page.screenshot({ path: 'output/playwright/' + name + '.png' })
  }
  await page.keyboard.press('p')
  await snap('base')
  for (const [name, n, input] of [
    ['prep', 190, { dy: -201 / 90 }],
    ['swing', 29, { dy: 238 / 38 }],
    ['impact', 12, { dy: 238 / 38 }],
    ['low', 120, { dy: 250 / 90 }],
    ['wide', 160, { dx: -1.8, dy: -1.6 }],
    ['move', 260, { x: 1, z: 1 }],
    ['lunge', 150, { action: 'lunge', z: -1 }],
    ['dive', 220, { action: 'dive', x: -1 }],
    ['jump', 150, { action: 'jump', z: -1 }],
  ]) {
    await page.evaluate(
      ([name, n, input]) => {
        if (['move', 'dive', 'jump', 'lunge'].includes(name)) {
          lab.command('KeyR')
          lab.command('KeyP')
        }
        lab.advance(n, (i) => ({
          ...input,
          dy: i < 90 ? input.dy : 0,
          action: i === 0 ? input.action : undefined,
        }))
      },
      [name, n, input],
    )
    await snap(name)
  }
  await page.keyboard.press('r')
  await page.mouse.click(620, 445)
  await page.waitForFunction(() => document.pointerLockElement)
  await page.mouse.move(620, 244, { steps: 12 })
  await page.waitForTimeout(350)
  console.log('mouse', await page.evaluate(() => lab.state().c.target.toArray()))
  await page.keyboard.press('Enter')
  await page.waitForTimeout(950)
  await snap('air')
  await page.waitForTimeout(1500)
  await snap('end')
  await page.waitForFunction(() => lab.state().result)
  assert.equal(await page.evaluate(() => lab.state().result), 'Miss')
  await page.keyboard.press('v')
  await page.waitForTimeout(500)
  await snap('replay')
  await page.keyboard.press('v')
  await page.keyboard.press('Backquote')
  await snap('analysis')
  await page.keyboard.press('h')
  await snap('help')
} finally {
  await browser.close()
}
