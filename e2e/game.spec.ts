import { expect, test as base, type Page } from '@playwright/test';

const KEY = 'holo-hustle:save';

// Every test runs without the art server and fails on any page error.
const test = base.extend<{ errors: string[] }>({
  errors: [async ({ page, context }, use) => {
    const errors: string[] = [];
    await context.route('**/assets.tcgdex.net/**', r => r.abort());
    page.on('pageerror', e => errors.push(e.message));
    await use(errors);
    expect(errors).toEqual([]);
  }, { auto: true }],
});

const rows = (page: Page) => page.locator('.list .row');
const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('button', { name });
const stored = (page: Page) => page.evaluate(k => localStorage.getItem(k)!, KEY);
/** Opens the game with this text as the saved game. */
async function openWith(page: Page, save: string) {
  await page.goto('/');
  await page.evaluate(v => sessionStorage.setItem('next', v), save);
  await page.addInitScript(k => {
    const v = sessionStorage.getItem('next');
    if (v !== null) { localStorage.setItem(k, v); sessionStorage.removeItem('next'); }
  }, KEY);
  await page.reload();
}
async function buyFirst(page: Page) {
  await rows(page).first().click();
  await page.getByRole('button', { name: /^Buy for/ }).click();
  await expect(page.getByText('In the post.')).toBeVisible();
}

test('buy a card, wait for it, sell it, and keep the game after a reload', async ({ page }) => {
  await page.goto('/');
  await buyFirst(page);
  await page.getByRole('button', { name: '8×' }).click();
  await expect(page.getByLabel('Your price')).toBeVisible({ timeout: 15_000 });
  await page.getByLabel('Your price').fill('0.05');
  await page.getByRole('button', { name: 'Put up for sale' }).click();
  await page.getByRole('button', { name: 'Close details' }).click();
  await tab(page, 'History').click();
  await expect(page.getByText(/^Sold /).first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Pause' }).click();
  const cash = await page.locator('.purse b').first().textContent();
  await page.reload();
  await expect(page.locator('.purse b').first()).toHaveText(cash!);
});

test('nothing is wider than the screen', async ({ page }) => {
  await page.goto('/');
  await rows(page).first().click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('a damaged save starts a new game and keeps the old text', async ({ page }) => {
  await openWith(page, '{"version":1}');
  await expect(rows(page).first()).toBeVisible();
  await expect(page.getByRole('status')).toContainText('damaged');
  expect(await page.evaluate(() => localStorage.getItem('holo-hustle:damaged-save'))).toBe('{"version":1}');
});

test('a save from before a card set existed still opens', async ({ page }) => {
  await page.goto('/');
  await buyFirst(page);
  const save = JSON.parse(await stored(page));
  for (const id in save.markets) if (id.startsWith('base3')) delete save.markets[id];
  await openWith(page, JSON.stringify(save));
  await expect(tab(page, 'My cards (1)')).toBeVisible();
  await expect(rows(page).first()).toBeVisible();
});

test('a backup can be downloaded and loaded, and a wrong file changes nothing', async ({ page }) => {
  await page.goto('/');
  await buyFirst(page);
  await page.getByRole('button', { name: 'Close details' }).click();
  await page.getByText('Back up or move your game').click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download backup' }).click()]);
  const path = await file.path();
  await page.getByRole('button', { name: 'Start a new game' }).click();
  await page.getByRole('button', { name: 'Yes, start again' }).click();
  await expect(tab(page, 'My cards (0)')).toBeVisible();
  await page.getByLabel('Or paste a copied one').fill('hello');
  await page.getByRole('button', { name: 'Load pasted backup' }).click();
  await expect(page.getByRole('status')).toContainText('unchanged');
  await page.getByLabel(/^Load a backup file/).setInputFiles(path);
  await expect(tab(page, 'My cards (1)')).toBeVisible();
});

test('a second tab takes over without overwriting the first', async ({ page, context }) => {
  await page.goto('/');
  const other = await context.newPage();
  await other.goto('/');
  await buyFirst(other);
  await expect(page.getByText('Playing in another tab')).toBeVisible();
  await page.getByRole('button', { name: 'Play here instead' }).click();
  await expect(tab(page, 'My cards (1)')).toBeVisible();
  await expect(other.getByText('Playing in another tab')).toBeVisible();
});

test('open two packs, one card at a time and then all at once', async ({ page }) => {
  await page.goto('/');
  await buyFirst(page);
  const save = JSON.parse(await stored(page));
  save.items = [1, 2].map(n => ({ id: save.nextId + n, product: `base${n}-pack`, condition: 1, cost: 400, arrives: 0 }));
  await openWith(page, JSON.stringify(save));
  await tab(page, 'My cards (2)').click();
  await rows(page).first().click();
  await page.getByRole('button', { name: '1×' }).click();
  await page.getByRole('button', { name: 'Open this pack' }).click();
  for (let i = 1; i <= 11; i++) {
    await expect(page.getByText(`Card ${i} of 11`)).toBeVisible();
    await page.keyboard.press('Enter');
  }
  await expect(page.getByRole('heading', { name: /^Your pack is worth/ })).toBeVisible();
  await expect(page.locator('.pulls li')).toHaveCount(11);
  await page.getByRole('button', { name: 'Open another (1 left)' }).click();
  await page.getByRole('button', { name: 'Skip to the end' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(tab(page, 'My cards (22)')).toBeVisible();
  await expect(page.getByRole('button', { name: '1×' })).toHaveAttribute('aria-pressed', 'true');
});
