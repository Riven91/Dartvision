import { test, expect, type Page } from '@playwright/test'
const click = (p: Page, s: string) => p.getByRole('button', { name: s, exact: true }).first().click()
const shot = (p: Page, name: string) => p.screenshot({ path: 'test-results/' + name + '.png' })
async function setup(p: Page, n: number) {
  await p.goto('/')
  await click(p, 'Turniere')
  await click(p, '+ Neues Turnier')
  const start = p.getByText('TURNIER STARTEN', { exact: true })
  await expect(start).toBeInViewport()
  await expect(start).toBeDisabled()
  await click(p, 'Weiter ›')
  await p
    .locator('textarea')
    .fill(
      Array.from({ length: n }, (_, i) => ['Nina', 'Jonas', 'Mira', 'Noah'][i] || 'Gast ' + i).join(','),
    )
  await click(p, 'Spieler hinzufügen')
  await click(p, 'Weiter ›')
  await p.getByLabel('Startwert').fill('40')
  await p.getByLabel('Anwurf').selectOption('Erster Spieler')
  await click(p, 'Weiter ›')
  await expect(start).toBeEnabled()
  await start.click()
  await expect(p.locator('.current')).toBeVisible()
}
test('Turnier offline vom ersten Dart bis zum Sieg', async ({ page: p, context }) => {
  await setup(p, 4)
  await shot(p, 'cup')
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await click(p, 'MATCH STARTEN')
  await click(p, 'Ohne Kamera spielen')
  await click(p, '20')
  await expect(p.locator('.score strong')).toHaveText('20')
  await p.reload()
  await click(p, 'Turniere')
  await click(p, 'Fortsetzen')
  await click(p, 'MATCH FORTSETZEN')
  await expect(p.locator('.score strong')).toHaveText('20')
  await click(p, 'Double')
  await click(p, 'D10')
  for (let i = 0; i < 2; i++) {
    await click(p, 'NÄCHSTES MATCH STARTEN')
    await click(p, 'Double')
    await click(p, 'D20')
  }
  await expect(p.locator('.podium h1')).toHaveText('Nina')
  await p
    .locator('.podium')
    .evaluate(async (n) => Promise.all(n.getAnimations().map((x) => x.finished)).then(() => undefined))
  await shot(p, 'podium')
  await p.reload()
  await click(p, 'Turniere')
  await click(p, 'Öffnen')
  await expect(p.locator('.podium h1')).toHaveText('Nina')
})
test('32 Spieler, responsive Turnieransichten', async ({ page: p }) => {
  const cpu = await p.context().newCDPSession(p)
  await cpu.send('Emulation.setCPUThrottlingRate', { rate: 3 })
  await setup(p, 32)
  await cpu.send('Emulation.setCPUThrottlingRate', { rate: 1 })
  await click(p, 'Turnierbaum')
  for (const [width, height, deviceScaleFactor] of [
    [320, 568],
    [360, 800],
    [390, 844],
    [412, 915],
    [768, 1024],
    [1024, 768],
    [1280, 720],
    [1366, 768],
    [1920, 1080],
    [2560, 1440],
    [3840, 2160],
    [1097, 617, 1.75],
    [683, 384, 2],
  ]) {
    await p.setViewportSize({ width, height })
    if (deviceScaleFactor) {
      const c = await p.context().newCDPSession(p)
      await c.send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor,
        mobile: false,
      })
    }
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(0)
    await expect(p.locator('.tree .fixture')).toHaveCount(31)
    if (width === 1280) {
      await p.locator('.tree').scrollIntoViewIfNeeded()
      await shot(p, 'tree')
    }
  }
})
test('Kameraausfall, Ersatzeingabe, Ergebnis ändern und Verwaltungsaktion rückgängig', async ({
  page: p,
}) => {
  await setup(p, 2)
  await p.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('Denied', 'NotAllowedError')
    }
  })
  await click(p, 'MATCH STARTEN')
  await click(p, 'Kamera starten')
  await expect(p.getByText(/Kamerazugriff verweigert/)).toBeVisible()
  await click(p, 'Ohne Kamera spielen')
  await click(p, 'Double')
  await click(p, 'D20')
  await click(p, 'Verwaltung')
  p.on('dialog', (d) => d.accept(d.type() === 'prompt' ? '0:1' : undefined))
  await click(p, 'Ergebnis korrigieren')
  await expect(p.locator('.podium h1')).toHaveText('Jonas')
  await click(p, 'Verwaltung')
  await click(p, 'Letzte Verwaltung rückgängig')
  await expect(p.locator('.podium h1')).toHaveText('Nina')
  const download = p.waitForEvent('download')
  await click(p, 'JSON speichern')
  const file = await (await download).path()
  await click(p, '‹ Turniere')
  await p.locator('input[type=file]').setInputFiles(file)
  await expect(p.locator('.podium h1')).toHaveText('Nina')
})
test('Zweiter Tab sieht den Live-Stand, kein doppelter Matchstart', async ({ page: p, context }) => {
  await setup(p, 4)
  const other = await context.newPage()
  await other.goto('/')
  await click(other, 'Turniere')
  await click(other, 'Öffnen')
  await click(p, 'MATCH STARTEN')
  await expect(other.getByText('MATCH FORTSETZEN').first()).toBeVisible()
  await click(other, 'Zuschauer')
  await click(p, 'Ohne Kamera spielen')
  await click(p, '20')
  await expect(other.locator('.duel strong').first()).toHaveText('20')
  await other.setViewportSize({ width: 1366, height: 768 })
  await expect(other.locator('.audience h2').last()).toBeInViewport({ ratio: 1 })
  await shot(other, 'audience')
  await other.close()
})
test('Kleines Touchgerät, Liga und ungültiger Import', async ({ page: p }) => {
  await p.setViewportSize({ width: 320, height: 568 })
  await p.goto('/')
  await p.getByText('Turniere', { exact: true }).tap()
  await p
    .locator('input[type=file]')
    .setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await expect(p.getByRole('alert')).toContainText('Ungültiger')
  await click(p, '+ Neues Turnier')
  await click(p, 'Jeder gegen jeden')
  await click(p, 'Weiter ›')
  await p.locator('textarea').fill('Nina,Ines,Lea,Noah,Tom')
  await click(p, 'Spieler hinzufügen')
  await expect(p.getByText('TURNIER STARTEN')).toBeInViewport()
  await click(p, 'Weiter ›')
  await click(p, 'Weiter ›')
  await click(p, 'TURNIER STARTEN')
  await click(p, 'Live-Tabelle')
  await expect(p.locator('tbody tr')).toHaveCount(5)
  await expect(p.getByText('MATCH STARTEN').first()).toBeVisible()
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})
