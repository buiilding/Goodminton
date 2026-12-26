import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

assert.ok(existsSync('dist/motion/sub11-clear-001.json'), 'Run npm run build first')
assert.ok(!existsSync('dist/motion-local'), 'Production must omit local library and camera footage')
mkdirSync('output/recorded', { recursive: true })
const server = spawn(
  process.execPath,
  [
    'node_modules/vite/bin/vite.js',
    'preview',
    '--host',
    '127.0.0.1',
    '--port',
    '5190',
    '--strictPort',
  ],
  { windowsHide: true, stdio: 'pipe' },
)
const base = 'http://127.0.0.1:5190'
let browser
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Preview startup timeout')), 10000)
    server.on('error', reject)
    server.on('exit', (code) => {
      if (code) reject(Error(`Preview exited ${code}`))
    })
    server.stdout.on('data', (d) => {
      if (String(d).includes('5190')) {
        clearTimeout(timer)
        resolve()
      }
    })
  })
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const errors = [],
    requests = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => requests.push(r.url()))
  await page.goto(base + '/?recorded')
  await page.waitForFunction(() =>
    document.querySelector('#stage').textContent.includes('sub09-clear-001'),
  )
  assert.equal(await page.evaluate(() => window.lab), undefined)
  await page.keyboard.press('x')
  await page.waitForFunction(() =>
    document.querySelector('#stage').textContent.includes('preparing'),
  )
  await page.screenshot({ path: 'output/recorded/production-play.png' })
  await page.waitForFunction(() => document.querySelector('#stage').textContent.includes('ready'))
  await page.keyboard.press('f')
  await page.selectOption('#motionClip', 'sub11-clear-001')
  await page.waitForFunction(() =>
    document.querySelector('#stage').textContent.includes('sub11-clear-001'),
  )
  await page.keyboard.press('x')
  await page.waitForFunction(() =>
    document.querySelector('#stage').textContent.includes('preparing'),
  )
  await page.goto(base + '/?timed')
  await page.waitForFunction(() =>
    document.querySelector('#stage').textContent.includes('sub09-clear-001'),
  )
  assert.equal(await page.locator('#mode').inputValue(), 'timed')
  await page.mouse.click(700, 420)
  await page.waitForFunction(() => document.pointerLockElement != null)
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.querySelector('#stage').textContent.includes('loaded'))
  await page.mouse.move(700, 350, { steps: 6 })
  await page.waitForFunction(() => document.querySelector('#stage').textContent.includes('swing'))
  await page.screenshot({ path: 'output/recorded/production-timed.png' })
  await page.keyboard.press('Escape')
  await page.goto(base + '/motion.html')
  await page.waitForFunction(() =>
    document.querySelector('#provenance').textContent.includes('Sub09'),
  )
  assert.equal(await page.evaluate(() => window.motionLab), undefined)
  await page.selectOption('#participant', 'Sub11')
  await page.waitForFunction(() =>
    document.querySelector('#provenance').textContent.includes('Sub11'),
  )
  assert.deepEqual(errors, [])
  assert.ok(requests.every((url) => url.startsWith(base) || url.startsWith('data:')))
  console.log(
    'Portable production: both experts, timed mouse gesture, no local library/videos, external requests or dev inspection globals',
  )
} finally {
  await browser?.close()
  server.kill()
}
