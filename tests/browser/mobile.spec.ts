import { test, expect, type Page } from '@playwright/test'
const click = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).click()
async function start(p: Page, points = 501) {
  await click(p, 'Neues Spiel')
  await click(p, String(points))
  await click(p, 'Spiel starten')
}
async function manual(p: Page, n = 501) {
  await start(p, n)
  await click(p, 'Ohne Kamera spielen')
}
async function fit(p: Page) {
  expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
    0,
  )
  expect(
    await p
      .locator('button:visible')
      .evaluateAll((nodes) =>
        nodes.filter((n) => n.clientWidth < 46 || n.clientHeight < 46).map((n) => n.textContent),
      ),
  ).toEqual([])
}
const errors: string[] = []
test.beforeEach(async ({ page }) => {
  errors.length = 0
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
})
test.afterEach(() => expect(errors).toEqual([]))
for (const [width, height] of [
  [360, 800],
  [390, 844],
  [412, 915],
  [800, 360],
  [915, 412],
]) {
  test('Layout ' + width, async ({ page: p }) => {
    await p.setViewportSize({ width, height })
    await fit(p)
    await p.screenshot({ path: 'test-results/home' + width + '.png' })
    await manual(p)
    await fit(p)
    await p.screenshot({ path: 'test-results/game' + width + '.png' })
    await click(p, 'Triple')
    await click(p, 'T20')
    await click(p, 'Korrigieren')
    await p.getByRole('dialog').getByRole('button', { name: 'Double', exact: true }).click()
    await click(p, 'D20')
    await expect(p.locator('.score strong')).toHaveText('461')
    await click(p, 'Rückgängig')
    await expect(p.locator('.score strong')).toHaveText('501')
    await click(p, 'Scheibe')
    await p.locator('.disk').click()
    await expect(p.locator('.score strong')).toHaveText('451')
  })
}
test('Kamera verweigert und Wechsel', async ({ page: p }) => {
  await p.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('Denied', 'NotAllowedError')
    }
  })
  await start(p)
  await click(p, 'Kamera starten')
  await expect(p.getByText(/Kamerazugriff verweigert/)).toBeVisible()
  await click(p, 'Ohne Kamera spielen')
  await click(p, '20')
  await click(p, 'Manuell')
  await click(p, 'Assistiert')
  await expect(p.locator('.score strong')).toHaveText('481')
})
test('501 Spiel offline nach Reload', async ({ page: p, context }) => {
  await manual(p)
  for (let i = 0; i < 3; i++) {
    await click(p, 'Triple')
    await click(p, 'T20')
  }
  await expect(p.getByText('321', { exact: true })).toBeVisible()
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await p.reload()
  await click(p, 'Einstellungen')
  await expect(p.getByText('Offline bereit', { exact: true })).toBeVisible()
  await click(p, 'Start')
  await p.getByText('Spiel fortsetzen').click()
  await click(p, 'Nächster Spieler')
  await click(p, 'Summe')
  await p.locator('input').fill('179')
  await expect(p.getByText(/nicht möglich/)).toBeVisible()
  await p.locator('input').fill('180')
  await click(p, 'Aufnahme buchen')
  await click(p, 'Nächster Spieler')
  await p.locator('input').fill('141')
  await p.locator('select').last().selectOption('D12')
  await click(p, 'Checkout bestätigen')
  await expect(p.getByText('Spieler 1 gewinnt!')).toBeVisible()
  await click(p, 'Rückgängig')
  await expect(p.locator('.score strong')).toHaveText('141')
})
test('301 Einzelwürfe, Bust, Revanche', async ({ page: p }) => {
  await manual(p, 301)
  for (let i = 0; i < 3; i++) {
    await click(p, 'Triple')
    await click(p, 'T20')
  }
  await click(p, 'Nächster Spieler')
  for (let i = 0; i < 2; i++) {
    await click(p, 'Triple')
    await click(p, 'T20')
  }
  await expect(p.getByText(/Überworfen/)).toBeVisible()
  await click(p, 'Rückgängig')
  await click(p, '11')
  await click(p, 'Bullseye 50')
  await expect(p.getByText('Spieler 1 gewinnt!')).toBeVisible()
  await click(p, 'Revanche')
  await expect(p.locator('.score strong')).toHaveText('301')
})
test('Softdart, acht Spieler, Full Bull und Speicher löschen', async ({ page: p }) => {
  await click(p, 'Einstellungen')
  await click(p, 'Softdart')
  await p.getByLabel('Full Bull').check()
  await click(p, 'Start')
  await click(p, 'Neues Spiel')
  for (let i = 0; i < 6; i++) await click(p, 'Spieler hinzufügen')
  await fit(p)
  await click(p, 'Spiel starten')
  await click(p, 'Ohne Kamera spielen')
  await click(p, 'Bull 50')
  await expect(p.locator('.score strong')).toHaveText('451')
  await click(p, 'Startseite')
  await click(p, 'Einstellungen')
  p.once('dialog', (d) => d.accept())
  await click(p, 'Lokale Daten löschen')
  await expect(p.getByText('Steeldart', { exact: true })).toBeVisible()
  await expect(p.getByText('Spiel fortsetzen')).toHaveCount(0)
})
test('Training speichern', async ({ page: p }) => {
  await p.getByText('Trainingsmodus').click()
  await click(p, 'Ohne Kamera spielen')
  await click(p, 'Triple')
  await click(p, 'T20')
  await expect(p.locator('.score strong')).toHaveText('60')
  await click(p, 'Spielmenü')
  p.once('dialog', (d) => d.accept())
  await click(p, 'Training beenden')
  await click(p, 'Statistiken')
  await expect(p.locator('summary')).toContainText('Training')
})
