// End-to-end smoke test for Personal Car Driving Simulator:
// Serves dist/ with the managed asset Vite config so /manus-storage/... returns 200,
// verifies desktop driving (Chase, RHD Cockpit, Bonnet), Modes & Maps, Garage & Personal Car,
// Pause/Settings/Results, and mobile portrait/landscape zero-overlap HUD + hidden-until-touch stick.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const port = 4300 + Math.floor(Math.random() * 500)
const url = `http://127.0.0.1:${port}/`
const out = process.env.SHOTS_DIR ?? 'shots'
mkdirSync(out, { recursive: true })

const assetCfg = 'scripts/manus-game-assets/vite.config.mjs'
const viteArgs = [
  'node_modules/vite/bin/vite.js',
  'preview',
  ...(existsSync(assetCfg) ? ['--config', assetCfg] : []),
  '--port',
  String(port),
  '--strictPort',
  '--host',
  '127.0.0.1',
]
const server = spawn(process.execPath, viteArgs, { stdio: 'ignore', detached: false })
let browser
const guard = setTimeout(() => fail('timed out'), 150_000)

function cleanup() {
  clearTimeout(guard)
  try { server.kill('SIGTERM') } catch {}
}
async function fail(msg) {
  console.error(`smoke: FAIL — ${msg}`)
  await browser?.close().catch(() => {})
  cleanup()
  process.exit(1)
}

async function waitForServer() {
  for (let i = 0; i < 60; i += 1) {
    try {
      if ((await fetch(url)).ok) return
    } catch {}
    await new Promise(r => setTimeout(r, 250))
  }
  throw new Error('preview server did not start')
}

async function openGame(context, errors) {
  const page = await context.newPage()
  page.on('console', m => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', e => errors.push(String(e)))
  page.on('response', r => r.status() >= 400 && errors.push(`HTTP ${r.status()} ${r.url()}`))
  await page.goto(url)
  await page.waitForSelector('[data-screen="title"].is-active', { timeout: 30_000 })
  await page.evaluate(async () => {
    await document.fonts.ready
    const family = getComputedStyle(document.querySelector('.logo-text')).fontFamily
    if (!family.startsWith('"ManusCC0"') && !family.startsWith('ManusCC0,')) {
      throw new Error(`Unexpected game font: ${family}`)
    }
    if (![...document.fonts].some(face => face.family.replaceAll('"', '').replaceAll("'", '') === 'ManusCC0' && face.status === 'loaded')) {
      throw new Error('Bundled font did not load: ManusCC0')
    }
  })
  await page.waitForTimeout(800)
  return page
}

const state = page =>
  page.evaluate(() => {
    const { game } = window.__game
    const p = game.vehicle.position
    return {
      mode: game.mode,
      camMode: game.cam.mode,
      region: game.world.region.id,
      vehicle: game.vehicle.spec.id,
      run: game.run,
      tel: game.vehicle.getTelemetry(),
      pos: { x: p.x, y: p.y, z: p.z },
      yaw: game.vehicle.yaw,
      fov: game.cam.camera.fov,
    }
  })

function testGlbBase64() {
  const positions = new Float32Array([
    -1, 0, -2, 1, 0, -2, 1, 1, -2, -1, 1, -2,
    -1, 0, 2, 1, 0, 2, 1, 1, 2, -1, 1, 2,
  ])
  const indices = new Uint16Array([
    0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6,
    0, 3, 7, 0, 7, 4, 1, 5, 6, 1, 6, 2,
    3, 2, 6, 3, 6, 7, 0, 4, 5, 0, 5, 1,
  ])
  const binary = Buffer.concat([Buffer.from(positions.buffer), Buffer.from(indices.buffer)])
  const document = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [-1, 0, -2], max: [1, 1, 2] },
      { bufferView: 1, componentType: 5123, count: 36, type: 'SCALAR', min: [0], max: [7] },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength, target: 34963 },
    ],
    buffers: [{ byteLength: binary.length }],
  }
  const json = Buffer.from(JSON.stringify(document))
  const paddedJson = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)])
  const jsonOffset = 20
  const binaryHeaderOffset = jsonOffset + paddedJson.length
  const result = Buffer.alloc(binaryHeaderOffset + 8 + binary.length)
  result.write('glTF', 0)
  result.writeUInt32LE(2, 4)
  result.writeUInt32LE(result.length, 8)
  result.writeUInt32LE(paddedJson.length, 12)
  result.writeUInt32LE(0x4e4f534a, 16)
  paddedJson.copy(result, jsonOffset)
  result.writeUInt32LE(binary.length, binaryHeaderOffset)
  result.writeUInt32LE(0x004e4942, binaryHeaderOffset + 4)
  binary.copy(result, binaryHeaderOffset + 8)
  return result.toString('base64')
}

const probeMotion = (page, ref) =>
  page.evaluate(ref => {
    const { game } = window.__game
    const cam = game.camera
    cam.updateMatrixWorld(true)
    const pos = game.vehicle.position
    const f = cam.getWorldDirection(new cam.position.constructor())
    const len = Math.hypot(f.x, f.z) || 1
    const fwd = { x: f.x / len, z: f.z / len }
    const proj = p => {
      const v = new cam.position.constructor(p.x, p.y, p.z).project(cam)
      return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (1 - (v.y * 0.5 + 0.5)) * innerHeight }
    }
    const at = { x: pos.x, y: pos.y, z: pos.z }
    return {
      at,
      fwd,
      right: { x: -fwd.z, z: fwd.x },
      ref: proj(ref ?? at),
      mode: game.mode,
      elapsed: game.run.elapsed,
      speedKmh: game.vehicle.getTelemetry().speedKmh,
      yaw: game.vehicle.yaw,
    }
  }, ref)

const waitForSimulation = (page, elapsed, ms) =>
  page.waitForFunction(
    ({ elapsed, ms }) => {
      const { game } = window.__game
      return game.mode !== 'playing' || game.run.elapsed >= elapsed + ms / 1000
    },
    { elapsed, ms },
    { timeout: 12_000 },
  )

async function assertDrivingMotion(page) {
  // 1. Accelerate straight ahead with W
  const start = await probeMotion(page)
  await page.keyboard.down('KeyW')
  try {
    await waitForSimulation(page, start.elapsed, 1100)
  } finally {
    await page.keyboard.up('KeyW')
  }
  await page.waitForTimeout(150)
  const mid = await probeMotion(page, start.at)
  const df = { x: mid.at.x - start.at.x, z: mid.at.z - start.at.z }
  const forward = df.x * start.fwd.x + df.z * start.fwd.z
  const screenDy = mid.ref.y - start.ref.y
  if (forward < 3.0) throw new Error(`W did not drive forward along camera heading (forward=${forward.toFixed(2)} m)`)
  if (screenDy < 60) throw new Error(`W produced insufficient visible forward scroll (dy=${screenDy.toFixed(0)} px)`)
  console.log(`smoke: W drive ok — forward ${forward.toFixed(2)} m, speed ${mid.speedKmh} km/h, landmark dy ${screenDy.toFixed(0)} px`)

  // 2. Steer right while accelerating (W + D)
  const turnStart = await probeMotion(page)
  await page.keyboard.down('KeyW')
  await page.keyboard.down('KeyD')
  try {
    await waitForSimulation(page, turnStart.elapsed, 700)
  } finally {
    await page.keyboard.up('KeyD')
    await page.keyboard.up('KeyW')
  }
  await page.waitForTimeout(150)
  const turnEnd = await probeMotion(page, turnStart.at)
  const dt = { x: turnEnd.at.x - turnStart.at.x, z: turnEnd.at.z - turnStart.at.z }
  const right = dt.x * turnStart.right.x + dt.z * turnStart.right.z
  if (right < 0.8) throw new Error(`W+D did not steer vehicle to the right (right=${right.toFixed(2)} m)`)
  console.log(`smoke: W+D steer ok — right ${right.toFixed(2)} m, yaw delta ${(turnEnd.yaw - turnStart.yaw).toFixed(2)} rad`)
}

async function assertHudLayout(page, label) {
  const issues = await page.evaluate(selectors => {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const boxes = []
    const problems = []
    for (const sel of selectors) {
      const el = document.querySelector(sel)
      if (!el || el.hidden) continue
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.01) continue
      const r = el.getBoundingClientRect()
      if (r.width < 1 || r.height < 1) continue
      if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1) {
        problems.push(`${sel} clipped outside ${vw}x${vh}: [${r.left.toFixed(0)},${r.top.toFixed(0)},${r.right.toFixed(0)},${r.bottom.toFixed(0)}]`)
      }
      boxes.push({ sel, r })
    }
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i].r
        const b = boxes[j].r
        if (a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1) {
          problems.push(`${boxes[i].sel} overlaps ${boxes[j].sel}`)
        }
      }
    }
    return problems
  }, ['.hud-route-badge', '.hud-minimap', '.hud-quick', '.hud-cluster', '.touch-gas', '.touch-brake', '.touch-hb', '.hint.is-active'])
  if (issues.length) throw new Error(`${label} HUD layout failed:\n  ${issues.join('\n  ')}`)
}

async function assertModalFits(page, screenSelector, label) {
  const issues = await page.evaluate(sel => {
    const modal = document.querySelector(`${sel} .modal`)
    if (!modal) return [`missing modal for ${sel}`]
    const r = modal.getBoundingClientRect()
    const problems = []
    if (modal.scrollWidth > modal.clientWidth + 1) problems.push(`horizontal overflow (${modal.scrollWidth} > ${modal.clientWidth})`)
    if (r.left < -1 || r.top < -1 || r.right > window.innerWidth + 1 || r.bottom > window.innerHeight + 1) {
      problems.push(`modal clipped outside ${window.innerWidth}x${window.innerHeight}`)
    }
    return problems
  }, screenSelector)
  if (issues.length) throw new Error(`${label} modal failed:\n  ${issues.join('\n  ')}`)
}

async function stickState(page) {
  return page.evaluate(() => {
    const el = document.querySelector('.touch-stick')
    const cs = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    return {
      active: el.classList.contains('is-active'),
      opacity: parseFloat(cs.opacity),
      cx: r.left + r.width / 2,
      cy: r.top + r.height / 2,
    }
  })
}

async function verifyTouchDrag(page, startX, startY, endX, endY, label) {
  const idle = await stickState(page)
  if (idle.active || idle.opacity > 0.01) throw new Error(`${label}: touch stick visible at rest (${JSON.stringify(idle)})`)
  const before = await state(page)
  const cdp = await page.context().newCDPSession(page)
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: startX, y: startY, id: 1 }] })
    await page.waitForFunction(() => {
      const el = document.querySelector('.touch-stick')
      return Boolean(el && el.classList.contains('is-active') && parseFloat(getComputedStyle(el).opacity) > 0.9)
    }, null, { timeout: 2000 })
    const active = await stickState(page)
    if (Math.hypot(active.cx - startX, active.cy - startY) > 6) {
      throw new Error(`${label}: touch stick appeared at (${active.cx.toFixed(0)},${active.cy.toFixed(0)}) instead of (${startX},${startY})`)
    }
    for (let step = 1; step <= 4; step += 1) {
      const t = step / 4
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: startX + (endX - startX) * t, y: startY + (endY - startY) * t, id: 1 }],
      })
      await page.waitForTimeout(45)
    }
    await page.waitForTimeout(700)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForFunction(() => {
      const el = document.querySelector('.touch-stick')
      return Boolean(el && !el.classList.contains('is-active') && parseFloat(getComputedStyle(el).opacity) <= 0.01)
    }, null, { timeout: 2000 })
  } finally {
    await cdp.detach()
  }
  const after = await state(page)
  const moved = Math.hypot(after.pos.x - before.pos.x, after.pos.z - before.pos.z)
  if (moved < 0.8) throw new Error(`${label}: touch drag barely moved car (${moved.toFixed(2)} m)`)
  console.log(`smoke: ${label} touch drag moved ${moved.toFixed(1)} m (portrait FOV ${after.fov.toFixed(1)}°)`)
}

try {
  await waitForServer()
  const args = ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-unsafe-swiftshader']
  const sysChrome = existsSync('/usr/bin/chromium')
    ? '/usr/bin/chromium'
    : existsSync('/usr/bin/chromium-browser')
      ? '/usr/bin/chromium-browser'
      : undefined
  browser = await chromium
    .launch({ args, ...(sysChrome ? { executablePath: sysChrome } : {}) })
    .catch(() => chromium.launch({ args }))
    .catch(() => chromium.launch({ args, channel: 'chrome' }))
  const errors = []

  // Desktop 1280x720 flow
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'en-US' })
  const page = await openGame(desktop, errors)
  await page.screenshot({ path: `${out}/01-title-en.png` })

  // Modes & Regions screen
  await page.click('[data-action="modes"]')
  await page.waitForSelector('[data-screen="modes"].is-active')
  await page.waitForTimeout(300)
  await assertModalFits(page, '[data-screen="modes"]', 'desktop-modes')
  await page.screenshot({ path: `${out}/02-modes.png` })
  await page.click('[data-screen="modes"] [data-action="back"]')
  await page.waitForSelector('[data-screen="title"].is-active')

  // Garage & Personal Car screen
  await page.click('[data-action="garage"]')
  await page.waitForSelector('[data-screen="garage"].is-active')
  await page.waitForTimeout(700)
  await page.screenshot({ path: `${out}/03-garage.png` })
  await page.click('[data-tab="personal"]')
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${out}/04-personal-car.png` })
  await page.click('[data-tab="vehicles"]')
  await page.waitForTimeout(200)
  await page.click('[data-screen="garage"] [data-action="play"]')
  await page.waitForSelector('[data-screen="hud"].is-active')
  await page.waitForTimeout(400)

  // Drive forward & steer on Sivaganga Pilot
  await assertDrivingMotion(page)
  await assertHudLayout(page, 'desktop-hud')
  await page.screenshot({ path: `${out}/05-drive-chase.png` })

  // Cycle camera to RHD Cockpit (C)
  await page.keyboard.press('KeyC')
  await page.waitForFunction(() => window.__game.game.cam.mode === 'cockpit', { timeout: 6000 })
  await page.waitForTimeout(350)
  const cockpitState = await state(page)
  if (cockpitState.camMode !== 'cockpit') throw new Error(`expected cockpit camera after C, got ${cockpitState.camMode}`)
  await page.screenshot({ path: `${out}/06-drive-cockpit.png` })
  // Cycle back to Chase
  await page.keyboard.press('KeyC')
  await page.waitForFunction(() => window.__game.game.cam.mode === 'bonnet', { timeout: 6000 })
  await page.keyboard.press('KeyC')
  await page.waitForFunction(() => window.__game.game.cam.mode === 'chase', { timeout: 6000 })
  await page.waitForTimeout(350)

  // Verify Hill Driving & Off-Road regions with SUV & 4x4
  await page.evaluate(() => {
    const { game } = window.__game
    game.start('western_ghats_hill', 'hill_base', 'vaigai_suv', false)
  })
  const suvVisual = await page.evaluate(() => {
    const { vehicle } = window.__game.game
    const names = []
    vehicle.exteriorGroup.traverse(object => names.push(object.name))
    return {
      vehicleId: vehicle.spec.id,
      hasBody: Boolean(vehicle.exteriorGroup.getObjectByName('suv_body')),
      hasSpare: Boolean(vehicle.exteriorGroup.getObjectByName('suv_spare_tire')),
      hasRetiredGlb: Boolean(vehicle.exteriorGroup.getObjectByName('glb_vaigai_suv')),
      names,
    }
  })
  if (!suvVisual.hasBody || !suvVisual.hasSpare || suvVisual.hasRetiredGlb) {
    throw new Error(`expected the generic SUV body and spare tire without the retired SUV GLB: ${JSON.stringify(suvVisual)}`)
  }
  await page.waitForTimeout(900)
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(800)
  await page.keyboard.up('KeyW')
  await page.waitForTimeout(250)
  await page.screenshot({ path: `${out}/07-hill-drive.png` })

  await page.evaluate(() => {
    const { game } = window.__game
    game.start('pachamalai_offroad', 'off_ford', 'nilgiri_4x4', false)
  })
  await page.waitForTimeout(900)
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(800)
  await page.keyboard.up('KeyW')
  await page.waitForTimeout(250)
  await page.screenshot({ path: `${out}/08-offroad-drive.png` })

  // Pause -> Settings -> Back -> End & Summary Results
  await page.keyboard.press('Escape')
  await page.waitForSelector('[data-screen="pause"].is-active')
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${out}/09-pause.png` })
  await page.click('[data-screen="pause"] [data-action="settings"]')
  await page.waitForSelector('[data-screen="settings"].is-active')
  await page.waitForTimeout(300)
  await assertModalFits(page, '[data-screen="settings"]', 'desktop-settings')
  await page.screenshot({ path: `${out}/10-settings.png` })
  await page.keyboard.press('Escape')
  await page.waitForSelector('[data-screen="pause"].is-active')
  await page.click('[data-screen="pause"] [data-action="finish"]')
  await page.waitForSelector('[data-screen="results"].is-active')
  await page.waitForTimeout(450)
  await page.screenshot({ path: `${out}/11-results.png` })
  await desktop.close()

  // Personal Car request -> Drive Proxy -> playable route
  const personalContext = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'en-US' })
  const personalPage = await openGame(personalContext, errors)
  await personalPage.click('[data-action="garage"]')
  await personalPage.waitForSelector('[data-screen="garage"].is-active')
  await personalPage.click('[data-tab="personal"]')
  await personalPage.fill('[name="carNickname"]', 'My Trail Car')
  await personalPage.selectOption('[name="carCategory"]', '4x4 Off-Roader')
  await personalPage.selectOption('[name="carTransmission"]', 'manual')
  const tinyPngBase64 = await personalPage.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 2
    canvas.height = 2
    const context = canvas.getContext('2d')
    if (!context) throw new Error('could not create test photo canvas')
    context.fillStyle = '#73808c'
    context.fillRect(0, 0, 2, 2)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  const tinyPng = Buffer.from(tinyPngBase64, 'base64')
  for (const slot of ['front', 'rear', 'left', 'right', 'dashboard', 'steering', 'interior']) {
    await personalPage.locator(`input[data-photo-slot="${slot}"]`).setInputFiles({
      name: `${slot}.png`, mimeType: 'image/png', buffer: tinyPng,
    })
  }
  await personalPage.check('[name="carConsent"]')
  await personalPage.click('[data-action="submit-personal"]')
  await personalPage.waitForSelector('.personal-saved-list .sub-item')
  await personalPage.getByText('Photos are saved on this device. Other angles stay here as references. Use Generate from One Photo only if you want to send the selected exterior shot to your local Hunyuan service.').waitFor()
  if (!(await personalPage.locator('.personal-saved-list [data-action="drive-personal"]').isDisabled())) {
    throw new Error('personal car became drivable before its generated model was saved')
  }
  const mockGlb = testGlbBase64()
  await personalPage.route('http://127.0.0.1:8081/**', async route => {
    const request = route.request()
    const cors = {
      'access-control-allow-origin': new URL(url).origin,
      'access-control-allow-headers': 'authorization,content-type',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
    }
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors })
    } else if (request.url().endsWith('/send')) {
      await route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ uid: 'smoke-personal-car' }) })
    } else if (request.url().includes('/status/smoke-personal-car')) {
      await route.fulfill({
        status: 200,
        headers: { ...cors, 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'completed', model_base64: mockGlb }),
      })
    } else {
      await route.fulfill({ status: 404, headers: cors })
    }
  })
  await personalPage.fill('[name="hunyuanKey"]', 'a'.repeat(32))
  await personalPage.check('[name="apiConsent"]')
  await personalPage.click('.personal-saved-list [data-action="generate-personal"]')
  await personalPage.waitForFunction(() => {
    const feedback = document.querySelector('.personal-feedback')
    return feedback?.textContent?.startsWith('Generated model saved') || feedback?.classList.contains('is-error')
  })
  const generationFeedback = await personalPage.locator('.personal-feedback').textContent()
  if (!generationFeedback?.startsWith('Generated model saved')) {
    throw new Error(`mock personal-car generation failed: ${generationFeedback}`)
  }
  if (await personalPage.locator('.personal-saved-list [data-action="drive-personal"]').isDisabled()) {
    throw new Error('personal car stayed disabled after its generated model was saved')
  }
  const storedPhotoCount = await personalPage.evaluate(async () => {
    const id = window.__game.save.data.personalSubmissions[0].id
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('mycarsim-personal-car-photos')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const saved = await new Promise((resolve, reject) => {
      const request = db.transaction('submissions', 'readonly').objectStore('submissions').get(id)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    return Object.values(saved?.photos ?? {}).filter(photo => photo.blob instanceof Blob && photo.blob.size > 0).length
  })
  if (storedPhotoCount !== 7) throw new Error(`expected 7 real image Blobs in IndexedDB, found ${storedPhotoCount}`)
  await personalPage.click('.personal-saved-list [data-action="drive-personal"]')
  await personalPage.waitForSelector('[data-screen="hud"].is-active')
  await personalPage.waitForFunction(() => window.__game.game.mode === 'playing')
  const personalState = await state(personalPage)
  if (personalState.vehicle !== 'nilgiri_4x4') throw new Error(`4x4 personal car selected wrong proxy: ${personalState.vehicle}`)
  const mountedPersonalModel = await personalPage.evaluate(() => {
    const vehicle = window.__game.game.vehicle
    return Boolean(vehicle.exteriorGroup.getObjectByName('glb_personal')) &&
      vehicle.exteriorGroup.getObjectByName('fallback_body')?.visible === false
  })
  if (!mountedPersonalModel) throw new Error('generated model did not mount as the driven car exterior')
  if (personalState.tel.transmission !== 'manual') throw new Error(`personal transmission not applied: ${personalState.tel.transmission}`)
  await personalPage.keyboard.down('KeyW')
  try {
    await waitForSimulation(personalPage, personalState.run.elapsed, 1000)
  } finally {
    await personalPage.keyboard.up('KeyW')
  }
  const personalAfter = await state(personalPage)
  const personalMoved = Math.hypot(personalAfter.pos.x - personalState.pos.x, personalAfter.pos.z - personalState.pos.z)
  if (personalMoved < 0.8) throw new Error(`generated personal-car exterior did not drive under throttle (${personalMoved.toFixed(2)} m)`)
  console.log(`smoke: generated personal-car exterior drove ${personalMoved.toFixed(1)} m under category physics`)
  await personalPage.screenshot({ path: `${out}/15-personal-car-proxy-drive.png` })
  console.log('smoke: generated personal-car exterior saved, mounted, and driven using 4x4 category physics')
  await personalContext.close()

  // Phone Portrait 390x844
  const portrait = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'en-US',
  })
  const portraitPage = await openGame(portrait, errors)
  await portraitPage.tap('[data-action="play"]')
  await portraitPage.waitForSelector('[data-screen="hud"].is-active')
  await portraitPage.waitForTimeout(550)
  const pState = await state(portraitPage)
  if (!(pState.fov > 70)) throw new Error(`expected widened portrait FOV, got ${pState.fov.toFixed(1)}°`)
  await assertHudLayout(portraitPage, 'phone-portrait')
  await portraitPage.screenshot({ path: `${out}/12-phone-portrait-hud.png` })
  await verifyTouchDrag(portraitPage, 95, 560, 95, 500, 'phone-portrait')
  await portraitPage.tap('.hud-pause')
  await portraitPage.waitForSelector('[data-screen="pause"].is-active')
  await portraitPage.tap('[data-screen="pause"] [data-action="settings"]')
  await portraitPage.waitForSelector('[data-screen="settings"].is-active')
  await portraitPage.waitForTimeout(300)
  await assertModalFits(portraitPage, '[data-screen="settings"]', 'phone-portrait-settings')
  await portraitPage.screenshot({ path: `${out}/13-phone-portrait-settings.png` })
  await portrait.close()

  // Phone Landscape 844x390
  const landscape = await browser.newContext({
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'en-US',
  })
  const landscapePage = await openGame(landscape, errors)
  await landscapePage.tap('[data-action="play"]')
  await landscapePage.waitForSelector('[data-screen="hud"].is-active')
  await landscapePage.waitForTimeout(550)
  const lIdle = await stickState(landscapePage)
  if (lIdle.active || lIdle.opacity > 0.01) throw new Error(`phone-landscape: touch stick visible at rest (${JSON.stringify(lIdle)})`)
  await assertHudLayout(landscapePage, 'phone-landscape')
  await landscapePage.screenshot({ path: `${out}/14-phone-landscape-hud.png` })
  await landscape.close()

  if (errors.length) throw new Error(`console/network errors:\n  ${errors.join('\n  ')}`)
  await browser.close()
  cleanup()
  console.log(`smoke: OK — all 15 screenshots written to ${out}/`)
} catch (err) {
  await fail(err?.message ?? String(err))
}
