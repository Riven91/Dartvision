import { test, expect } from '@playwright/test'
import { reference } from '../../src/calibration'
import { steel } from '../../src/geometry'
test('Kamera, fünf Punkte, Worker und assistierte Bestätigung', async ({ page: p }) => {
  const errors: string[] = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto('/')
  const click = async (name: string) => p.getByRole('button', { name, exact: true }).click()
  await click('Einstellungen')
  await p.getByLabel('Diagnosemodus').check()
  await click('Start')
  await p.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 480
    canvas.id = 'testCamera'
    canvas.hidden = true
    document.body.appendChild(canvas)
    const g = canvas.getContext('2d')!
    for (let i = 0; i < 480; i += 8)
      for (let j = 0; j < 480; j += 8) {
        g.fillStyle = (i + j) % 16 ? '#c2c2c2' : '#808080'
        g.fillRect(i, j, 8, 8)
      }
    const stream = canvas.captureStream(12)
    stream.getVideoTracks()[0].getSettings = () => ({ deviceId: 'test-camera' })
    navigator.mediaDevices.getUserMedia = async () => stream
    setInterval(() => g.fillRect(0, 0, 1, 1), 90)
  })
  await click('Neues Spiel')
  await click('Spiel starten')
  await click('Kamera starten')
  await click('Standbild aufnehmen')
  const area = p.locator('canvas.precision')
  for (let i = 0; i < 5; i++) {
    const pt = reference(i, steel).target
    const box = (await area.boundingBox())!
    await area.click({
      position: { x: (0.5 + pt.x / 440) * box.width, y: (0.5 + pt.y / 440) * box.height },
    })
    if (i !== 4) await click('Nächster Punkt')
  }
  await click('Kalibrierung prüfen')
  await expect(p.getByText('Livebild stabil')).toBeVisible()
  await click('Übereinstimmung bestätigen')
  await expect(p.getByText('Wurfbereit', { exact: true })).toBeVisible({ timeout: 8000 })
  await expect(p.getByText(/OpenCV · WASM/)).toBeVisible()
  await p.evaluate(() => {
    const g = document.querySelector<HTMLCanvasElement>('#testCamera')!.getContext('2d')!
    g.fillStyle = '#111'
    g.fillRect(140, 184, 140, 8)
    g.fillRect(240, 172, 46, 32)
  })
  await expect(p.getByRole('dialog')).toBeVisible({ timeout: 8000 })
  await p.getByRole('button', { name: 'Feld auswählen' }).click()
  await p.getByRole('dialog').getByRole('button', { name: '19', exact: true }).click()
  await expect(p.locator('.score strong')).toHaveText('482')
  await expect(p.getByText('Wurfbereit', { exact: true })).toBeVisible()
  await click('Assistiert')
  await p.getByRole('dialog').getByRole('button', { name: 'Manuell', exact: true }).click()
  await expect(p.locator('.score strong')).toHaveText('482')
  expect(errors).toEqual([])
})
test.describe('Fallback', () => {
  test.use({ serviceWorkers: 'block' })
  test('Automatik ohne OpenCV, Praxistest, Entfernung und Moduswechsel', async ({ page: p }) => {
    test.setTimeout(110000)
    await p.route('**/opencv.js', (route) => route.abort())
    await p.goto('/')
    await p.getByText('Einstellungen').click()
    await p.getByLabel('Diagnosemodus').check()
    await p.getByText('Start', { exact: true }).click()
    await p.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 480
      canvas.id = 'testCamera'
      canvas.hidden = true
      document.body.appendChild(canvas)
      const g = canvas.getContext('2d')!
      function draw(n: number) {
        for (let i = 0; i < 480; i += 8)
          for (let j = 0; j < 480; j += 8) {
            g.fillStyle = (i + j) % 16 ? '#c2c2c2' : '#808080'
            g.fillRect(i, j, 8, 8)
          }
        for (let i = 0; i < n; i++) {
          g.fillStyle = '#111'
          g.fillRect(118, 235 + i * 53, 146, 8)
          g.fillRect(225, 223 + i * 53, 45, 32)
        }
      }
      draw(0)
      document.addEventListener('darts', (e) => draw((e as CustomEvent).detail))
      navigator.mediaDevices.getUserMedia = async () => {
        const stream = canvas.captureStream(12)
        stream.getVideoTracks()[0].getSettings = () => ({ deviceId: 'test-camera' })
        return stream
      }
      setInterval(() => g.fillRect(0, 0, 1, 1), 90)
    })
    await p.getByText('Kamera einrichten').click()
    await p.getByText('Standbild aufnehmen').click()
    const area = p.locator('canvas.precision')
    for (let i = 0; i < 5; i++) {
      const pt = reference(i, steel).target,
        box = (await area.boundingBox())!
      await area.click({
        position: { x: (0.5 + pt.x / 440) * box.width, y: (0.5 + pt.y / 440) * box.height },
      })
      if (i !== 4) await p.getByText('Nächster Punkt').click()
    }
    await p.getByText('Kalibrierung prüfen').click()
    await expect(p.getByText('Livebild stabil')).toBeVisible()
    await p.getByText('Übereinstimmung bestätigen').click()
    await p.getByText('Praxistest starten').click()
    const draw = (n: number) =>
      p.evaluate((count) => document.dispatchEvent(new CustomEvent('darts', { detail: count })), n)
    const ready = () => expect(p.getByText('Wurfbereit', { exact: true })).toBeVisible({ timeout: 8000 })
    for (let turn = 0; turn < 4; turn++) {
      for (let n = 1; n <= 3; n++) {
        await ready()
        await draw(n)
        const dialog = p.getByRole('dialog')
        await expect(dialog).toBeVisible({ timeout: 8000 })
        await expect(dialog).toContainText('Vorschlag')
        await dialog.getByRole('button', { name: /bestätigen/ }).click({ timeout: 5000 })
      }
      await expect(p.getByText('Scheibe ist frei')).toBeVisible()
      await draw(0)
      await expect(p.getByText('Scheibe ist frei')).toHaveCount(0, { timeout: 8000 })
    }
    await expect(p.getByText(/12 richtig/)).toBeVisible()
    await p.getByText('Automatik aktivieren').click()
    await p.getByText('Start', { exact: true }).click()
    await p.getByText('Neues Spiel').click()
    await p.getByText('Spiel starten').click()
    await p.getByText('Gespeicherte Position prüfen').click({ timeout: 5000 })
    await expect(p.getByText('Livebild stabil')).toBeVisible()
    await p.getByText('Übereinstimmung bestätigen').click()
    await expect(p.getByText('Wurfbereit', { exact: true })).toBeVisible()
    await expect(p.getByText(/Canvas ·/)).toBeVisible()
    await p.evaluate(() => document.dispatchEvent(new CustomEvent('darts', { detail: 1 })))
    await expect(p.locator('.score strong')).toHaveText('490', { timeout: 8000 })
    await p.getByText('Nächster Spieler').click()
    await expect(p.getByText('Scheibe ist frei')).toBeVisible()
    await p.evaluate(() => document.dispatchEvent(new CustomEvent('darts', { detail: 0 })))
    await expect(p.getByText('Scheibe ist frei')).toHaveCount(0, { timeout: 8000 })
    await p.getByRole('button', { name: 'Automatik', exact: true }).click()
    await p.getByRole('dialog').getByText('Manuell').click()
    await expect(p.getByText('490')).toBeVisible()
  })
})
