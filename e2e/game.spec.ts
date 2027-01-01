import { expect, test as base, type Page } from '@playwright/test';

const KEY = 'holo-hustle:save';

// Every test runs without the art servers and fails on any page error.
const test = base.extend<{ errors: string[] }>({
  errors: [async ({ page, context }, use) => {
    const errors: string[] = [];
    await context.route(/assets\.tcgdex\.net|images\.pokemontcg\.io|tcgplayer-cdn\.tcgplayer\.com|images\.scrydex\.com/, r => r.abort());
    page.on('pageerror', e => errors.push(e.message));
    await use(errors);
    expect(errors).toEqual([]);
  }, { auto: true }],
});

const GOALS = ['sale', 'holo', 'auction', 'thousand', 'ten', 'shop', 'week', 'packs', 'set', 'dealer', 'sets', 'fortune'];
const rows = (page: Page) => page.locator('.list .row');
const tab = (page: Page, name: string | RegExp) => page.getByRole('navigation').getByRole('button', { name });
const isPhone = (page: Page) => page.viewportSize()!.width < 600;
/** Selling and Settings have no place of their own in the phone's menu. */
async function visit(page: Page, name: 'Selling' | 'Settings') {
  if (isPhone(page)) {
    await tab(page, name === 'Selling' ? /^Inventory/ : 'Progress').click();
    await page.locator('.list').getByRole('button', { name: new RegExp(`^${name}`) }).click();
  } else await tab(page, name === 'Selling' ? /^Selling/ : name).click();
}
/** Phones keep the price range and the like behind a button. */
async function moreFilters(page: Page) {
  const button = page.getByRole('button', { name: /^More filters/ });
  if (await button.isVisible() && await button.getAttribute('aria-expanded') === 'false') await button.click();
}
const stored = (page: Page) => page.evaluate(k => localStorage.getItem(k)!, KEY);
/** Opens the game with this text as the saved game. */
async function openWith(page: Page, save: string, milestones = false) {
  // Milestones hand out packs, which would change what most tests count.
  if (!milestones) try { save = JSON.stringify({ ...JSON.parse(save), goals: Object.fromEntries(GOALS.map(id => [id, 0])) }); } catch { /* a damaged save stays as it is */ }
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
  await tab(page, 'Progress').click();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await expect(page.getByText(/^Sold /).first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Pause' }).click();
  const cash = await page.locator('.player .purse b').first().textContent();
  await page.reload();
  await expect(page.locator('.player .purse b').first()).toHaveText(cash!);
});

test('nothing is wider than the screen', async ({ page }) => {
  await page.goto('/');
  await rows(page).first().click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('a damaged save starts a new game and keeps the old text', async ({ page }) => {
  await openWith(page, '{"version":1}', true);
  await expect(rows(page).first()).toBeVisible();
  await expect(page.getByRole('status')).toContainText('damaged');
  expect(await page.evaluate(() => localStorage.getItem('holo-hustle:damaged-save'))).toBe('{"version":1}');
});

test('a backup can be downloaded and loaded, and a wrong file changes nothing', async ({ page }) => {
  await page.goto('/');
  await buyFirst(page);
  await page.getByRole('button', { name: 'Close details' }).click();
  await visit(page, 'Settings');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download backup' }).click()]);
  const path = await file.path();
  await page.getByRole('button', { name: 'Start a new game' }).click();
  await page.getByRole('button', { name: 'Yes, start again' }).click();
  await expect(tab(page, /^Inventory$/)).toBeVisible();
  await visit(page, 'Settings');
  await page.getByLabel('Or paste a copied one').fill('hello');
  await page.getByRole('button', { name: 'Load pasted backup' }).click();
  await expect(page.getByRole('status')).toContainText('unchanged');
  await page.getByLabel(/^Load a backup file/).setInputFiles(path);
  await expect(tab(page, 'Inventory 1')).toBeVisible();
});

test('a second tab takes over without overwriting the first', async ({ page, context }) => {
  await page.goto('/');
  const other = await context.newPage();
  await other.goto('/');
  await buyFirst(other);
  await expect(page.getByText('Playing in another tab')).toBeVisible();
  await page.getByRole('button', { name: 'Play here instead' }).click();
  await expect(tab(page, 'Inventory 1')).toBeVisible();
  await expect(other.getByText('Playing in another tab')).toBeVisible();
});

test('open two packs, one card at a time and then all at once', async ({ page }) => {
  await page.goto('/');
  await buyFirst(page);
  const save = JSON.parse(await stored(page));
  save.items = [1, 2].map(n => ({ id: save.nextId + n, product: `base${n}-pack`, condition: 1, cost: 400, arrives: 0 }));
  await openWith(page, JSON.stringify(save));
  await tab(page, 'Inventory 2').click();
  await rows(page).first().click();
  await page.getByRole('button', { name: '1×' }).click();
  await page.getByRole('button', { name: 'Open this pack' }).click();
  for (let i = 1; i <= 11; i++) {
    await expect(page.getByText(`Card ${i} of 11`)).toBeVisible();
    await page.keyboard.press('Enter');
  }
  await expect(page.getByRole('heading', { name: /^Your pack is worth/ })).toBeVisible();
  await expect(page.locator('.pulls li')).toHaveCount(11);
  await page.getByRole('button', { name: /^Sell the 10 commons and uncommons for/ }).click();
  await page.getByRole('button', { name: 'Open another (1 left)' }).click();
  await page.getByRole('button', { name: 'Skip to the end' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(tab(page, 'Inventory 12')).toBeVisible();
  await page.getByRole('button', { name: /^Sell all 10 commons and uncommons for/ }).click();
  await expect(tab(page, 'Inventory 2')).toBeVisible();
  await expect(page.getByRole('button', { name: '1×' })).toHaveAttribute('aria-pressed', 'true');
});

test('listings stay put while the clock runs, until the player asks for new ones', async ({ page }) => {
  await page.goto('/');
  const names = () => page.locator('.list .name').allTextContents();
  const before = await names();
  await page.getByRole('button', { name: '8×' }).click();
  const more = page.getByRole('button', { name: /^Refresh, \d+ new$/ });
  await expect(page.getByRole('button', { name: 'Refresh', exact: true })).toBeVisible();
  await expect(more).toBeVisible();
  await page.getByRole('button', { name: 'Pause' }).click();
  expect(await names()).toEqual(before);
  await more.click();
  await expect(page.getByRole('button', { name: 'Refresh', exact: true })).toBeVisible();
  expect(await names()).not.toEqual(before);
});

test('searching from any page shows matching listings', async ({ page }) => {
  test.skip(isPhone(page), 'phones only show the search box where there is a list to search');
  await page.goto('/');
  await tab(page, 'Progress').click();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await page.getByLabel('Search the market').fill('saur');
  await expect(page.getByRole('heading', { name: 'Results for “saur”' })).toBeVisible();
  for (const name of await page.locator('.list .name').allTextContents()) expect(name).toContain('saur');
});

test('haggle over a listing, and trade a card for it', async ({ page }) => {
  await page.goto('/');
  await buyFirst(page);
  const save = JSON.parse(await stored(page));
  save.items = [{ id: save.nextId + 1, product: 'base1-4', condition: 1, cost: 400, arrives: 0 }];
  await openWith(page, JSON.stringify(save));
  await page.getByLabel('Sort by').selectOption('high');
  await rows(page).nth(5).click();
  await page.locator('.detail').evaluate(e => Promise.all(e.getAnimations().map(x => x.finished)));   // it slides in on a phone
  // Send offer and Back take the exact place of Buy and Make an offer.
  const spot = async (name: string | RegExp) => page.locator('.detail').getByRole('button', { name }).evaluate(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
  const buyAt = await spot(/^Buy for/), offerAt = await spot('Make an offer');
  await page.getByRole('button', { name: 'Make an offer' }).click();
  await expect(page.getByRole('button', { name: 'Send offer' })).toBeVisible();
  expect([await spot('Send offer'), await spot('Back')]).toEqual([buyAt, offerAt]);
  await page.getByLabel('Cash', { exact: true }).fill('0.01');
  await page.getByRole('button', { name: 'Send offer' }).click();
  await expect(page.getByText(/^That’s far too low/)).toBeVisible();
  await page.getByLabel('Cash', { exact: true }).fill('5');
  await page.getByRole('button', { name: /^Charizard, market/ }).click();
  await page.getByRole('button', { name: 'Send offer' }).click();
  await expect(page.getByText('In the post.')).toBeVisible();
  await page.getByRole('button', { name: 'Close details' }).click();
  await tab(page, 'Progress').click();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await expect(page.getByText(/^Traded Charizard and \$5.00 for /)).toBeVisible();
});

test('answer offers from strangers', async ({ page }) => {
  await page.goto('/');
  await buyFirst(page);
  const save = JSON.parse(await stored(page)), id = save.nextId + 10;
  const card = { product: 'base1-4', condition: 1, cost: 400, arrives: 0 }, offer = { from: 'mall_kid7', patience: 3, said: 'Hello.', ends: 999 };
  save.items = [{ id, ...card }, { id: id + 1, ...card }];
  save.offers = [
    { id: id + 2, item: id, cards: [], cash: 500, limit: 700, ...offer },
    { id: id + 3, item: id + 1, cards: ['base2-1'], cash: 300, limit: 9000, ...offer },
    { id: id + 4, cards: ['base2-2'], cash: -100, limit: 0, ...offer },
  ];
  await openWith(page, JSON.stringify(save));
  await tab(page, 'Offers 3').click();
  const deals = page.locator('.deal');
  await deals.nth(0).getByRole('button', { name: 'Decline' }).click();
  await deals.nth(0).getByRole('button', { name: 'Accept' }).click();
  await expect(tab(page, 'Inventory 2')).toBeVisible();
  await deals.nth(0).getByRole('button', { name: 'Counter' }).click();
  await page.getByLabel('Cash you want').fill('9');
  await page.getByRole('button', { name: 'Ask' }).click();
  await expect(deals.nth(0)).toContainText('I can go up to $6.00.');
  await deals.nth(0).getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByText(/^No offers right now/)).toBeVisible();
});

test('buy packs from the store and open them all', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Buy 1 Base Set pack' }).click();
  await page.getByRole('button', { name: 'Buy 1 Lost Origin pack' }).click();
  await page.getByRole('button', { name: 'Buy 1 Fossil pack' }).click();
  await expect(page.locator('.store li').nth(0)).toContainText('Sold out');
  await page.getByRole('button', { name: 'Open all 3' }).click();
  await expect(page.getByRole('heading', { name: /^Your 3 packs are worth/ })).toBeVisible();
  await expect(page.locator('.pulls li')).toHaveCount(3);
  await page.getByRole('button', { name: /^Sell the 29 commons and uncommons for/ }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  // The three rares, a pack for the first sale, and another if there was a holo.
  await expect(tab(page, /^Inventory [45]$/)).toBeVisible();
});

test('cards keep their size when details open, and the chosen one stays in view', async ({ page }) => {
  await page.goto('/');
  const card = rows(page).nth(20);
  await card.scrollIntoViewIfNeeded();
  const before = (await card.boundingBox())!;
  await card.click();
  await expect(page.getByRole('button', { name: 'Close details' })).toBeVisible();
  const after = (await card.boundingBox())!;
  expect([after.width, after.height]).toEqual([before.width, before.height]);
  if (page.viewportSize()!.width > 1180) expect(after).toEqual(before);   // the side panel is always there
  await expect(card).toBeInViewport();
});

test('the bottom bar shows cash, inventory, the goal and the reputation level', async ({ page }) => {
  await page.goto('/');
  const bar = page.getByRole('contentinfo');
  await expect(bar.getByLabel('Reputation')).toHaveText('NewcomerSell $400.00 more for Regular');
  // Pointing at the level explains it, and so does a tap.
  const level = bar.getByLabel('Reputation'), about = level.getByRole('status');
  await expect(about).toHaveCount(0);
  await level.hover();
  await expect(about).toContainText('more to become Regular, with 2 packs of each set a week');
  await page.locator('#search').hover();
  await expect(about).toHaveCount(0);
  await level.getByRole('button').dispatchEvent('click', { pointerType: 'touch' });
  await expect(about).toBeVisible();
  await expect(about).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(about).toHaveCount(0);
  await expect(bar).toContainText('Cash + inventory / goal$100.00 + $0 / $1,000');
});

test('Shipping lists only what is on its way', async ({ page }) => {
  test.skip(page.viewportSize()!.width <= 1180, 'the side menu has room for it on wide screens only');
  await page.goto('/');
  const shipping = page.getByLabel('Shipping');
  await expect(shipping).toContainText('Nothing on its way');
  await page.getByRole('button', { name: 'Buy 1 Base Set pack' }).click();
  await expect(shipping.getByRole('button')).toHaveCount(0);
  await buyFirst(page);
  await expect(shipping.getByRole('button')).toHaveCount(1);
  await expect(shipping).toContainText(/\d days? left/);
});

test('list several cards at once, then change their prices together', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Buy 1 Base Set pack' }).click();
  await page.getByRole('button', { name: 'Open a pack' }).click();
  await page.getByRole('button', { name: 'Skip to the end' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  // The pricing bar opens over the list, so the cards stay where they are.
  const place = () => rows(page).first().evaluate(e => e.getBoundingClientRect().top);
  let before = await place();
  const button = (await page.getByRole('button', { name: 'List several' }).boundingBox())!;
  await page.getByRole('button', { name: 'List several' }).click();
  const bar = (await page.getByRole('group', { name: 'List several' }).boundingBox())!;
  expect(Math.abs(bar.y - button.y)).toBeLessThan(16);   // it opens where the button was
  expect(await place()).toBe(before);
  await page.getByRole('button', { name: 'Cancel' }).click();
  expect(await place()).toBe(before);
  await page.getByRole('button', { name: 'List several' }).click();
  const cards = rows(page).and(page.locator(':enabled'));   // packs can't be listed together
  await cards.nth(0).click();
  await cards.nth(1).click();
  await page.getByLabel('Price each at').selectOption('90');
  await page.getByRole('button', { name: 'List 2' }).click();
  await visit(page, 'Selling');
  await expect(page.getByText('2 of 10 places used')).toBeVisible();
  await expect(rows(page).first()).toContainText('% below');
  before = await place();
  await page.getByRole('button', { name: 'Change several prices' }).click();
  await expect(page.getByRole('group', { name: 'Reprice several' })).toBeVisible();
  expect(await place()).toBe(before);
  await page.getByRole('button', { name: 'Pick all 2' }).click();
  await page.getByLabel('Price each at').selectOption('110');
  await page.getByRole('button', { name: 'Reprice 2' }).click();
  await expect(rows(page).first()).toContainText('% above');
});

test('the inventory groups copies and can be searched without leaving the page', async ({ page }) => {
  await page.goto('/');
  await buyFirst(page);
  const save = JSON.parse(await stored(page)), id = save.nextId + 10;
  save.items = ['base1-4', 'base1-4', 'base2-1'].map((product, i) => ({ id: id + i, product, condition: 1, cost: 400, arrives: 0 }));
  save.items.push({ id: id + 3, product: 'base1-4', condition: 1, cost: 400, arrives: 72 });
  await openWith(page, JSON.stringify(save));
  await tab(page, 'Inventory 4').click();
  await expect(rows(page)).toHaveCount(3);
  await expect(page.locator('.list')).toContainText('2 copies');
  await expect(page.locator('.list')).toContainText('In the post, 3 days left');
  await page.getByLabel('Search your inventory').fill('chari');
  await expect(rows(page)).toHaveCount(2);
  await tab(page, 'Market').click();
  await expect(page.getByLabel('Search the market')).toHaveValue('');
});

test('the set filter groups sets by year and filters the list', async ({ page }) => {
  await page.goto('/');
  const set = page.getByLabel('Set', { exact: true });
  await expect(set.locator('optgroup[label="1999"] option')).toHaveText(['Base Set', 'Jungle', 'Fossil']);
  await set.selectOption('Jungle');
  await expect(rows(page).first()).toContainText('Jungle');
  for (const text of await page.locator('.list .sub').allTextContents()) expect(text).toContain('Jungle');
});

test('listings can be limited to a price range', async ({ page }) => {
  await page.goto('/');
  const prices = async () => (await page.locator('.list .cost b').allTextContents()).map(t => Number(t.slice(1)));
  await moreFilters(page);
  await page.getByLabel('Lowest price').fill('0.50');
  await page.getByLabel('Highest price').fill('3');
  await expect.poll(async () => Math.max(...await prices())).toBeLessThanOrEqual(3);
  expect(Math.min(...await prices())).toBeGreaterThanOrEqual(0.5);
  await page.getByLabel('Lowest price').fill('9');
  await expect(page.getByText('The lowest price is above the highest.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search and filters' }).click();
  await expect(page.getByLabel('Highest price')).toHaveValue('');
  await expect(rows(page).first()).toBeVisible();
});

test('the hour moves on while the clock runs', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('contentinfo')).toContainText('Mon, Day 1, Week 1, Year 1 12 AM');
  await page.getByRole('button', { name: '1×' }).click();
  await expect(page.getByRole('contentinfo')).toContainText('Day 1, Week 1, Year 1 3 AM');
  // The day never runs into the money, at any width.
  for (const width of [320, 390, 760, 900, 1181, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const [money, date] = await Promise.all(['.purse p', '.date'].map(async s => (await page.locator(s).boundingBox())!));
    expect(money.x + money.width <= date.x || date.y + date.height <= money.y + 2 || money.y + money.height <= date.y + 2, `${width} wide`).toBe(true);
  }
});

test('hints follow a new player and stay dismissed', async ({ page }) => {
  await page.goto('/');
  const place = () => page.locator('.store').evaluate(e => e.getBoundingClientRect().top), before = await place();
  await expect(page.getByRole('note')).toContainText('Turn $100 into $1,000');
  await page.getByRole('button', { name: 'Buy 1 Base Set pack' }).click();
  await expect(page.getByRole('note')).toContainText('Your first pack is ready');
  await page.getByRole('button', { name: 'Dismiss this hint' }).click();
  await expect(page.getByRole('note')).toHaveCount(0);
  expect(await place()).toBe(before);   // hints float, so the page never moves
  await page.reload();
  await expect(rows(page).first()).toBeVisible();
  await expect(page.getByRole('note')).toHaveCount(0);
});

/** Opens a game with one card, and one offer for it. */
async function openWithOffer(page: Page) {
  await page.goto('/');
  await buyFirst(page);
  const save = JSON.parse(await stored(page)), id = save.nextId + 10;
  save.items = [{ id, product: 'base1-4', condition: 1, cost: 400, arrives: 0 }];
  save.offers = [{ id: id + 1, item: id, cards: [], cash: 500, limit: 700, from: 'mall_kid7', patience: 3, said: 'Hello.', ends: 999 }];
  await openWith(page, JSON.stringify(save));
}

test('countering an offer leaves the list where it is', async ({ page }) => {
  await openWithOffer(page);
  await tab(page, /^Offers/).click();
  const height = () => page.locator('.list .deal').evaluate(e => e.getBoundingClientRect().height), before = await height();
  await page.getByRole('button', { name: 'Counter' }).click();
  await expect(page.getByLabel('Cash you want')).toBeVisible();
  expect(await height()).toBe(before);
});

test('an offer for a card also shows in its details', async ({ page }) => {
  await openWithOffer(page);
  await tab(page, 'Inventory 1').click();
  await rows(page).first().click();
  await page.getByLabel('Offers for this').getByRole('button', { name: 'Accept' }).click();
  await expect(tab(page, /^Inventory$/)).toBeVisible();
});

for (const height of [720, 900]) test(`filters stay in place while the lists scroll, ${height} high`, async ({ page }) => {
  await page.setViewportSize({ width: page.viewportSize()!.width, height });
  await page.goto('/');
  for (const set of ['Jungle', 'Fossil']) await page.getByRole('button', { name: `Buy 1 ${set} pack` }).click();
  await page.getByRole('button', { name: 'Open all 2' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  for (const name of ['Inventory', 'Market']) {
    await tab(page, name).click();
    await rows(page).last().scrollIntoViewIfNeeded();
    await expect(rows(page).first()).not.toBeInViewport();
    await expect(page.getByLabel('Set', { exact: true })).toBeInViewport();
    await expect(page.locator('#search')).toBeInViewport();
    // A new choice starts the list from the top.
    await page.getByLabel('Sort by').selectOption('name');
    await expect(rows(page).first()).toBeInViewport();
  }
});

test('Space pauses and 1, 2 and 3 set the speed, except while typing', async ({ page }) => {
  await page.goto('/');
  const speed = (name: string) => page.getByRole('button', { name, exact: true });
  await page.keyboard.press('2');
  await expect(speed('3×')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Space');
  await expect(speed('Play')).toBeVisible();
  // After a click on a card, Space still means the clock and doesn't press the card again.
  await rows(page).first().click();
  await page.keyboard.press('Space');
  await expect(speed('3×')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('3');
  await expect(speed('8×')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Close details' }).click();
  await page.locator('#search').click();
  await page.keyboard.type('a 1');
  await expect(page.locator('#search')).toHaveValue('a 1');
  await expect(speed('Play')).toBeVisible();
  // Reached with Tab, a button still answers to Space.
  await page.locator('#search').fill('');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(speed('Play')).toBeVisible();
});

test('each page keeps its own filters, through other pages and a reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Buy 1 Jungle pack' }).click();
  await page.getByRole('button', { name: 'Open a pack' }).click();
  await page.getByRole('button', { name: 'Skip to the end' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByLabel('Sort by').selectOption('name');
  await page.locator('#search').fill('a');
  await tab(page, 'Market').click();
  await expect(page.locator('#search')).toHaveValue('');
  await page.getByLabel('Set', { exact: true }).selectOption('base3');
  await page.getByLabel('Rarity').selectOption('holo');
  await moreFilters(page);
  await page.getByLabel('Highest price').fill('50');
  const check = async () => {
    await tab(page, 'Offers').click();
    await expect(page.locator('#search')).toHaveValue('');
    await tab(page, /^Inventory/).click();
    await expect(page.locator('#search')).toHaveValue('a');
    await expect(page.getByLabel('Sort by')).toHaveValue('name');
    await expect(page.getByLabel('Set', { exact: true })).toHaveValue('');
    await tab(page, 'Market').click();
    await expect(page.getByLabel('Set', { exact: true })).toHaveValue('base3');
    await expect(page.getByLabel('Rarity')).toHaveValue('holo');
    await expect(page.getByLabel('Highest price')).toHaveValue('50');
    await expect(page.locator('.list').getByText('Base Set, ')).toHaveCount(0);
  };
  await check();
  await page.reload();
  await check();
  // A new game starts with nothing filtered.
  await visit(page, 'Settings');
  await page.getByRole('button', { name: 'Start a new game' }).click();
  await page.getByRole('button', { name: 'Yes, start again' }).click();
  await expect(page.getByLabel('Set', { exact: true })).toHaveValue('');
});

/** Opens a game with a fresh Charizard and enough reputation for auctions and grading. */
async function dealer(page: Page) {
  await page.goto('/');
  await buyFirst(page);
  const save = JSON.parse(await stored(page)), id = save.nextId + 10;
  save.sold = 130_000; save.cash = 20000;
  save.items = [{ id, product: 'base1-4', condition: 0.97, cost: 400, arrives: 0 }];
  save.offers = [];
  await openWith(page, JSON.stringify(save));
}

test('bid on an auction, and see it under My bids', async ({ page }) => {
  await dealer(page);
  await tab(page, 'Auctions').click();
  await page.getByLabel('Sort by').selectOption('new');
  await rows(page).first().click();
  const panel = page.locator('.detail');
  await expect(panel.getByLabel('Condition')).toBeVisible();
  await page.getByLabel('Your highest bid').fill('0.01');
  await expect(page.getByRole('button', { name: 'Place bid' })).toBeDisabled();
  await page.getByLabel('Your highest bid').fill('190');
  await page.getByRole('button', { name: 'Place bid' }).click();
  await expect(panel).toContainText('You’re winning. Your highest bid is $190.00.');
  await expect(page.getByRole('contentinfo')).toContainText('$10.00');
  await page.getByRole('button', { name: 'Close details' }).click();
  await expect(rows(page).first()).toContainText('Winning');
  await page.getByRole('button', { name: 'My bids (1)' }).click();
  await expect(rows(page)).toHaveCount(1);
});

test('sell a card by auction, then call it off', async ({ page }) => {
  await dealer(page);
  await tab(page, /^Inventory/).click();
  await rows(page).first().click();
  await page.getByRole('button', { name: 'Auction', exact: true }).click();
  await page.getByLabel('Runs for').selectOption('7');
  await page.getByLabel('Starting price').fill('30');
  await page.getByRole('button', { name: 'Start auction' }).click();
  await expect(page.locator('.detail')).toContainText('Nobody has bid yet. Ends in 7 days.');
  await page.getByRole('button', { name: 'Close details' }).click();
  await visit(page, 'Selling');
  await expect(rows(page).first()).toContainText('Auction, ends in 7 days');
  await rows(page).first().click();
  await page.getByRole('button', { name: 'Cancel the auction' }).click();
  await expect(tab(page, 'Inventory 1')).toBeVisible();
});

test('inspect a card, get it graded, and see the grade', async ({ page }) => {
  await dealer(page);
  await tab(page, /^Inventory/).click();
  await rows(page).first().click();
  await expect(page.locator('.detail')).toContainText(/Looks like a grade (9 or )?10/);
  await page.getByRole('button', { name: 'Get it graded for $3.00' }).click();
  await expect(page.locator('.detail')).toContainText('Being graded. 10 days left');
  await page.getByRole('button', { name: 'Close details' }).click();
  await page.getByRole('button', { name: '8×' }).click();
  await expect(rows(page).first()).toContainText('Grade 10, Lanternfish Grading', { timeout: 25_000 });
  await page.getByRole('button', { name: 'Pause' }).click();
  await rows(page).first().click();
  await expect(page.locator('.detail')).toContainText('Graded by Lanternfish Grading');
});

test('see the signs of a fake, and throw one away', async ({ page }) => {
  await dealer(page);
  const save = JSON.parse(await stored(page)), [real] = save.items;
  // In this condition a fake shows it in photos too.
  const fake = { condition: 0.051, fake: true };
  save.items = [{ ...real, id: real.id + 1, ...fake, exposed: true, cost: 700 }];
  save.offers = [{ id: real.id + 2, from: 'mall_kid7', cards: ['base1-4'], looks: [fake], cash: -600, limit: 100, patience: 3, said: 'Wants to sell this.', ends: save.hour + 60 }];
  await openWith(page, JSON.stringify(save));
  await tab(page, /^Offers/).click();
  await expect(page.locator('.deal')).toContainText('It’s almost certainly a fake.');
  await tab(page, /^Inventory/).click();
  await expect(rows(page).first()).toContainText('A fake');
  await expect(page.getByRole('button', { name: 'List several' })).toBeDisabled();
  await rows(page).first().click();
  await expect(page.getByLabel('Your price')).toHaveCount(0);
  await page.getByRole('button', { name: 'Throw it away' }).click();
  await expect(rows(page)).toHaveCount(0);
});

test('choose between grading companies, and remember the choice', async ({ page }) => {
  await dealer(page);
  await tab(page, /^Inventory/).click();
  await rows(page).first().click();
  const panel = page.locator('.detail');
  await expect(panel.getByRole('button', { name: '3 days' })).toBeDisabled();
  const ten = panel.locator('.grades li').first(), before = await ten.textContent();
  await page.getByLabel('Grading company').selectOption('Pocket Slabs');
  await expect(ten).not.toHaveText(before!);
  await page.reload();
  await tab(page, /^Inventory/).click();
  await rows(page).first().click();
  await page.getByRole('button', { name: 'Get it graded for $1.20' }).click();
  await expect(panel).toContainText('Being graded. 7 days left');
});

test('a new set comes out, and the shop says which one leaves next', async ({ page }) => {
  await page.goto('/');
  await buyFirst(page);
  // The morning before Base Set 2, with nothing else going on.
  const save = JSON.parse(await stored(page)), hour = 115 * 24 - 1;
  await openWith(page, JSON.stringify({ ...save, hour, listings: [], items: [], auctions: [], offers: [] }));
  await expect(page.locator('.store li')).toHaveCount(6);
  await expect(page.locator('.store-foot')).toContainText('Base Set 2 comes out in');
  await page.getByRole('button', { name: '1×' }).click();
  await expect(page.getByRole('button', { name: 'Buy 1 Base Set 2 pack' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.store li')).toHaveCount(6);
  await expect(page.getByRole('button', { name: 'Buy 1 Base Set pack' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByLabel('Set', { exact: true }).locator('optgroup')).toHaveCount(4);   // 1999, 2000, 2022 and 2023
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('a set comes back years later, and the shop says so', async ({ page }) => {
  await page.goto('/');
  await buyFirst(page);
  // The evening before Base Set comes back. The clock stands well into the fourth year.
  const save = JSON.parse(await stored(page)), hour = 1160 * 24 - 1;
  await openWith(page, JSON.stringify({ ...save, hour, listings: [], items: [], auctions: [], offers: [] }));
  await expect(page.getByRole('contentinfo')).toContainText('Day 1160');
  await expect(page.locator('.store-foot')).toContainText('Base Set comes back in 1 day, and Neo Destiny leaves the shop then');
  await expect(page.getByRole('button', { name: 'Buy 1 Base Set pack' })).toHaveCount(0);
  await page.getByRole('button', { name: '1×' }).click();
  await expect(page.getByRole('button', { name: 'Buy 1 Base Set pack' })).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.locator('.store li')).toHaveCount(6);
});

test('order a copy, see it arrive, and read how close trouble is', async ({ page }) => {
  await dealer(page);
  await tab(page, /^Offers/).click();
  await page.getByRole('button', { name: 'Copies' }).click();
  await expect(page.locator('.copies')).toContainText('Nobody suspects you.');
  await page.getByLabel('Card').selectOption('base1-4');
  const order = page.getByRole('button', { name: /^Order it for/ }), good = await order.textContent();
  await page.getByRole('button', { name: 'Rough' }).click();
  await expect(order).not.toHaveText(good!);
  await order.click();
  await expect(page.locator('.copies')).toContainText('2 of 3 left this week');
  const save = JSON.parse(await stored(page));
  save.items.find((x: any) => x.copy === 0).arrives = save.hour;
  save.shady = { ...save.shady, suspicion: 30, until: save.hour + 100, bans: 1 };
  await openWith(page, JSON.stringify(save));
  await tab(page, /^Inventory/).click();
  await rows(page).filter({ hasText: 'A copy' }).click();
  await expect(page.locator('.detail')).toContainText('This is a copy you ordered.');
  await page.getByRole('button', { name: 'Put up for sale' }).click();
  await expect(page.getByRole('status')).toContainText('stopped you from selling');
  await page.getByRole('button', { name: 'Throw it away' }).click();
  await expect(rows(page).filter({ hasText: 'A copy' })).toHaveCount(0);
});

test('being thrown out ends the game, and a new one can start', async ({ page }) => {
  await dealer(page);
  const save = JSON.parse(await stored(page));
  save.shady = { suspicion: 60, bans: 3, until: 0, week: 0, made: 0, over: save.hour };
  await openWith(page, JSON.stringify(save));
  await expect(page.getByRole('dialog', { name: 'Game over' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Start a new game' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.player .purse b').first()).toHaveText('$100.00');
});

test('move between cards with the arrow keys', async ({ page }) => {
  await dealer(page);
  await rows(page).first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(rows(page).nth(1)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  const below = await page.evaluate(() => [...document.querySelectorAll('.list .row')].indexOf(document.activeElement!));
  expect(below).toBeGreaterThan(1);
  await page.keyboard.press('ArrowUp');
  await expect(rows(page).nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Close details' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Close details' })).toHaveCount(0);
  await expect(rows(page).nth(1)).toBeFocused();
  await page.keyboard.press('/');
  await expect(page.getByRole('searchbox')).toBeFocused();
});

test('the news lights up, leads to its cards and marks them', async ({ page }) => {
  await page.goto('/');
  await buyFirst(page);
  const g = JSON.parse(await stored(page)), day = Math.floor(g.hour / 24);
  g.news = [
    { id: g.nextId + 1, about: 'set', key: 'base2', day, up: true, line: 0, rumour: true, true: false },
    { id: g.nextId, about: 'pokemon', key: 'Gengar', day: day - 40, up: true, line: 0, rumour: false, true: true },
  ];
  await openWith(page, JSON.stringify(g));
  const news = page.locator('.top').getByRole('button', { name: /^News/ });
  await expect(news).toHaveAccessibleName('News, something new');
  const listAt = async () => (await page.locator('.tiles').boundingBox())!.y, before = await listAt();
  await news.click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Collectors rediscover Jungle' }).first()).toContainText('Rumour');
  await expect(page.locator('.news li').filter({ hasText: 'Gengar' })).toContainText('Prices are back to normal');
  await tab(page, 'Market').click();
  await expect(news).toHaveAccessibleName('News');
  expect(await listAt()).toBe(before);
  await news.click();
  await page.getByRole('button', { name: 'Show Jungle cards in the listings' }).click();
  await expect(rows(page).first()).toBeVisible();
  for (const text of await rows(page).allTextContents()) expect(text).toContain('Jungle');
  await rows(page).first().click();
  await expect(page.locator('.detail')).toContainText('Collectors rediscover Jungle (rumour)');
  await page.getByRole('button', { name: 'Close details' }).click();
  await page.getByRole('button', { name: 'Jungle cards ×' }).click();
  await expect(page.getByRole('button', { name: 'Buy 1 Fossil pack' })).toBeVisible();
});

test('a reload is not mistaken for another tab', async ({ page }) => {
  await page.goto('/');
  await buyFirst(page);
  await page.reload();
  const hear = (change: string) => page.evaluate(([key, more]) => { dispatchEvent(new StorageEvent('storage', { key, newValue: localStorage.getItem(key) + more })); }, [KEY, change]);
  await hear('');
  await tab(page, 'Offers').click();
  await expect(page.getByText('Playing in another tab')).toHaveCount(0);
  await hear(' ');
  await expect(page.getByText('Playing in another tab')).toBeVisible();
});

/** Notes down every sound the page makes: its notes in semitones above A4, and "noise". */
async function listen(page: Page) {
  await page.addInitScript(() => {
    const heard: string[] = (window as any).heard = [], make = AudioContext.prototype.createOscillator, hiss = AudioContext.prototype.createBufferSource;
    AudioContext.prototype.createOscillator = function () {
      const tone = make.call(this), set = tone.frequency.setValueAtTime;
      tone.frequency.setValueAtTime = function (hz, at) { heard.push(`${Math.round(12 * Math.log2(hz / 440))}`); return set.call(this, hz, at); };
      return tone;
    };
    AudioContext.prototype.createBufferSource = function () { heard.push('noise'); return hiss.call(this); };
  });
  const all = () => page.evaluate(() => (window as any).heard as string[]);
  return { all, forget: () => page.evaluate(() => { (window as any).heard.length = 0; }) };
}

test('sound can be turned down or off, and stays that way', async ({ page }) => {
  const ears = await listen(page);
  await dealer(page);
  await visit(page, 'Settings');
  const pick = (name: string) => page.getByRole('group', { name: 'Volume' }).getByRole('button', { name, exact: true });
  await expect(pick('Normal')).toHaveAttribute('aria-pressed', 'true');
  await pick('Quiet').click();
  await expect.poll(async () => (await ears.all()).length).toBeGreaterThan(0);
  await page.reload();
  await visit(page, 'Settings');
  await expect(pick('Quiet')).toHaveAttribute('aria-pressed', 'true');
  await pick('Off').click();
  await expect(page.getByRole('button', { name: /^Menu taps/ })).toBeDisabled();
  await page.reload();
  await tab(page, 'Market').click();
  await rows(page).first().click();
  await page.locator('.detail').getByRole('button', { name: /^Buy/ }).first().click();
  await page.waitForTimeout(300);
  expect(await ears.all()).toEqual([]);
});

test('menus tap softly, cards in a list stay silent, and taps have their own switch', async ({ page }) => {
  const ears = await listen(page);
  await page.goto('/');
  await rows(page).first().click();
  await page.waitForTimeout(200);
  expect(await ears.all()).toEqual([]);
  await page.getByRole('button', { name: 'Close details' }).click();
  await ears.forget();
  await tab(page, /^Inventory/).click();
  await expect.poll(async () => (await ears.all()).length).toBe(2);   // one tap, a little different each time
  await visit(page, 'Settings');
  await page.getByRole('button', { name: 'Menu taps are on' }).click();
  await page.waitForTimeout(200);
  await ears.forget();
  await tab(page, 'Market').click();
  await page.waitForTimeout(200);
  expect(await ears.all()).toEqual([]);
});

test('a bid that wins, one that is too low and a purchase each have their own sound', async ({ page }) => {
  const ears = await listen(page);
  await openRich(page, save => {
    const open = save.auctions.find((x: any) => !x.item);
    save.auctions = [
      { ...open, id: open.id, ends: save.hour + 90, start: 500, price: 0, bids: 0, leader: null, top: 0 },
      { ...open, id: open.id + 1, ends: save.hour + 90, start: 500, price: 500, bids: 1, leader: 'mall_kid7', top: 90_000 },
    ];
  });
  await tab(page, /^Auctions/).click();
  for (const sound of ['lost', 'won']) {
    await rows(page).filter({ hasText: sound === 'won' ? 'No bids' : '1 bid' }).first().click();
    await page.waitForTimeout(100);
    await ears.forget();
    await page.getByRole('button', { name: 'Place bid' }).click();
    await expect.poll(ears.all).toEqual(sound === 'won' ? ['0', '3'] : ['noise', '-14']);
    await page.getByRole('button', { name: 'Close details' }).click();
  }
  await tab(page, 'Market').click();
  await rows(page).first().click();
  await page.waitForTimeout(100);
  await ears.forget();
  await page.getByRole('button', { name: /^Buy for/ }).click();
  await expect.poll(ears.all).toEqual(['19', '14', '7']);
});

test('a backup stays quiet about what already happened in it', async ({ page }) => {
  const ears = await listen(page);
  await openRich(page);
  const save = JSON.parse(await stored(page));
  save.log.unshift({ hour: save.hour, kind: 'sold', text: 'Sold something', cents: 100 });
  await visit(page, 'Settings');
  await page.getByLabel('Or paste a copied one').fill(JSON.stringify(save));
  await page.getByRole('button', { name: 'Load pasted backup' }).click();
  await expect(page.getByText('Backup loaded.')).toBeVisible();
  await tab(page, 'Progress').click();
  await page.getByRole('button', { name: 'Sets', exact: true }).click();
  await page.waitForTimeout(100);
  await ears.forget();
  await page.getByRole('button', { name: 'Keep one of each' }).click();
  await expect.poll(ears.all).toEqual(['0', '3']);
});

test('everything can be reached on a phone turned on its side', async ({ page }) => {
  for (const [width, height] of [[844, 390], [667, 375]]) {
    await page.setViewportSize({ width, height });
    await openRich(page);
    const player = (await page.locator('.player').boundingBox())!;
    for (const b of await page.getByRole('navigation').getByRole('button').all()) {
      const box = (await b.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(player.y + 1);
    }
    await visit(page, 'Settings');
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  }
});

test('says so when the browser can’t save', async ({ page }) => {
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await page.goto('/');
  await page.getByRole('button', { name: 'Buy 1' }).first().click();
  await expect(page.getByRole('status')).toContainText('can’t save your game');
});

test('auctions and grading say when they open for a new player', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Buy 1 Base Set pack' }).click();
  await page.getByRole('button', { name: 'Open a pack' }).click();
  await page.getByRole('button', { name: 'Skip to the end' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await rows(page).filter({ hasNotText: 'booster pack' }).first().click();
  await expect(page.getByRole('button', { name: 'Auction', exact: true })).toBeDisabled();
  await expect(page.locator('.detail')).toContainText('Selling by auction opens at the Regular level.');
  await expect(page.locator('.detail')).toContainText('Getting cards graded opens at the Trusted seller level.');
});

/** A new game whose player is known well enough to rent a shop. */
async function openRich(page: Page, change: (save: any) => void = () => {}, milestones = false) {
  await page.goto('/');
  await buyFirst(page);
  const save = JSON.parse(await stored(page));
  save.cash = 100_000; save.sold = 200_000; save.wonAt = 1;
  change(save);
  await openWith(page, JSON.stringify(save), milestones);
}

test('rent a shop, fill it, set a price and sell to customers', async ({ page }) => {
  await openRich(page);
  await tab(page, /^Shop/).click();
  await page.getByRole('button', { name: /^Sign the lease for/ }).click();
  for (const set of ['Base Set', 'Jungle', 'Fossil']) await page.getByRole('button', { name: `Order a box of ${set}` }).click();
  await expect(page.getByText(/^1 more in/)).toHaveCount(3);
  await page.getByLabel('Weekly order of Fossil').selectOption('1');
  await page.getByRole('button', { name: 'Shelves', exact: true }).click();
  await page.getByLabel('Price on shelf 1').selectOption('100');
  await page.getByLabel('What shelf 1 holds').selectOption('Jungle packs');
  await page.getByRole('button', { name: '8×' }).click();
  await expect(page.locator('.person').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.day div', { hasText: 'Sales' }).locator('dd')).not.toHaveText('$0.00', { timeout: 15_000 });
  await page.reload();
  await tab(page, /^Shop/).click();
  await expect(page.getByLabel('Price on shelf 1')).toHaveValue('100');
});

test('nothing in the shop moves while the clock runs', async ({ page }) => {
  await openRich(page);
  await tab(page, /^Shop/).click();
  await page.getByRole('button', { name: /^Sign the lease for/ }).click();
  await page.getByRole('button', { name: 'Order a box of Jungle' }).click();
  await page.getByRole('button', { name: 'Shelves', exact: true }).click();
  const where = () => page.evaluate(() => ['.floor', '.notice', '.parts', '.racks li:last-child select'].map(s => { const b = document.querySelector(s)!.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(Math.round); }));
  const before = await where();
  await page.getByRole('button', { name: '8×' }).click();
  for (let i = 0; i < 12; i++) { await page.waitForTimeout(500); expect(await where()).toEqual(before); }
});

test('a shop with unpaid rent stays closed until it is paid', async ({ page }) => {
  await openRich(page);
  await tab(page, /^Shop/).click();
  await page.getByRole('button', { name: /^Sign the lease for/ }).click();
  const save = JSON.parse(await stored(page));
  save.shop.owes = 2000;
  await openWith(page, JSON.stringify(save));
  await tab(page, /^Shop/).click();
  await expect(page.getByText('Closed until the rent is paid')).toBeVisible();
  await page.getByRole('button', { name: 'Pay $20.00' }).click();
  await expect(page.getByText('Closed until the rent is paid')).toHaveCount(0);
});

test('the shop says what needs doing and explains the week', async ({ page }) => {
  await openRich(page);
  await tab(page, /^Shop/).click();
  await page.getByRole('button', { name: /^Sign the lease for/ }).click();
  await expect(page.getByText(/^Shelf 1 is empty/)).toBeVisible();
  await page.locator('.notice').getByRole('button', { name: /^Order 1 for/ }).click();
  await expect(page.getByText(/^Shelf 2 is empty/)).toBeVisible();
  await page.getByRole('button', { name: /^Order everything left for/ }).click();
  await expect(page.getByText('Nothing needs your attention.')).toBeVisible();
  await page.getByRole('button', { name: /^Shelf 2, Lost Origin packs/ }).click();
  await expect(page.locator('.racks li[data-on]')).toContainText('Lost Origin packs');
  await page.getByLabel('Price every shelf').selectOption('110');
  await expect(page.getByLabel('Price on shelf 3')).toHaveValue('110');
  const save = JSON.parse(await stored(page));
  save.shop.days = Array.from({ length: 9 }, () => ({ visitors: 10, buyers: 3, dear: 7, empty: 0, sales: 3000, costs: 270, goods: 2000, rent: 0, by: { 'base1 pack': { sold: 6, dear: 7 } } }));
  await openWith(page, JSON.stringify(save));
  await tab(page, /^Shop/).click();
  await page.getByRole('button', { name: 'Results', exact: true }).click();
  await expect(page.getByRole('row', { name: /^Profit/ })).toContainText('$51.10');
  await expect(page.getByText('49 of 70 people found it too expensive.')).toBeVisible();
  await expect(page.locator('.bars li')).toHaveCount(9);
});

test('haggle over a box, then give up the shop', async ({ page }) => {
  await openRich(page);
  await tab(page, /^Shop/).click();
  await page.getByRole('button', { name: /^Sign the lease for/ }).click();
  const save = JSON.parse(await stored(page));
  save.shop.back.base1 = 1;
  save.shop.asks = [{ id: save.nextId++, from: 'mall_kid7', set: 'base1', cash: 11_000, limit: 12_000, patience: 3, said: 'Would like a box.', ends: save.hour + 40 }];
  await openWith(page, JSON.stringify(save));
  await tab(page, /^Shop/).click();
  await page.locator('.parts').getByRole('button', { name: /^Offers/ }).click();
  await page.getByRole('button', { name: 'Counter' }).click();
  await page.getByLabel('Cash you want').fill('115');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(page.getByText('Nobody is waiting.')).toBeVisible();
  await page.getByRole('button', { name: 'Manage', exact: true }).click();
  await page.getByRole('button', { name: 'Give up the shop' }).click();
  await page.getByRole('button', { name: 'Yes, give it up' }).click();
  await expect(page.getByRole('heading', { name: 'Open your own shop' })).toBeVisible();
});

test('milestones give packs, and a set shows what is missing', async ({ page }) => {
  await openRich(page, s => { s.goals = {}; s.wonAt = null; }, true);
  await expect(tab(page, /^Inventory \d+$/)).toBeVisible();
  await tab(page, 'Progress').click();
  await expect(page.locator('.page .goals [data-done]').first()).toContainText('gave 1 booster pack');
  await page.getByRole('button', { name: 'Sets', exact: true }).click();
  await page.getByRole('button', { name: 'Keep one of each' }).click();
  await page.getByRole('button', { name: 'Only missing' }).click();
  await page.getByRole('button', { name: /^Charizard, missing/ }).click();
  await expect(page.getByLabel('Search the market')).toHaveValue('Charizard');
  await moreFilters(page);
  await page.getByRole('button', { name: 'Missing from my sets' }).click();
  expect(JSON.parse(await stored(page)).keepOne).toBe(true);
});

test('borrow money, advertise, and pay it all back', async ({ page }) => {
  await openRich(page);
  await tab(page, /^Shop/).click();
  await page.getByLabel('Amount to borrow').fill('200');
  await page.getByRole('button', { name: 'Borrow' }).click();
  await expect(page.getByText('You owe the bank $200.00.')).toBeVisible();
  await page.getByRole('button', { name: /^Sign the lease for/ }).click();
  await page.getByRole('button', { name: 'Manage', exact: true }).click();
  await page.getByRole('listitem').filter({ hasText: 'Flyers' }).getByRole('button').click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Flyers' }).getByRole('button')).toContainText('5 days left');
  await page.getByRole('button', { name: 'Pay it all' }).click();
  await expect(page.getByRole('button', { name: 'Borrow' })).toBeVisible();
});

test('unpaid bills end in bankruptcy, and the game goes on', async ({ page }) => {
  const ears = await listen(page);
  await openRich(page);
  await tab(page, /^Shop/).click();
  await page.getByRole('button', { name: /^Sign the lease for/ }).click();
  const save = JSON.parse(await stored(page));
  save.cash = 0; save.shop.owes = 4500; save.hour = 600; save.lateSince = 600 - 21 * 24 + 4; save.shop.rentDue = 700;
  await openWith(page, JSON.stringify(save));
  await tab(page, /^Shop/).click();
  await expect(page.getByText(/^You owe \$45.00. You go bankrupt in 1 day/)).toBeVisible();
  await page.getByRole('button', { name: '8×' }).click();
  await page.getByRole('button', { name: 'Carry on with what’s left' }).click();
  expect((await ears.all()).join()).toContain('-2,-5,-9,-14');   // whatever else just happened
  await expect(page.getByRole('heading', { name: 'Open your own shop' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the bottom bar keeps its height when the next goal is $10,000', async ({ page }) => {
  await page.goto('/');
  const before = (await page.locator('.player').boundingBox())!.height;
  await openRich(page);
  expect((await page.locator('.player').boundingBox())!.height).toBe(before);
});

test('plan a trade night, hold it, and sell a regular the card they want', async ({ page }) => {
  await openRich(page, save => { save.hour = 24 * 3 + 9; save.listings = []; save.auctions = []; save.offers = []; });
  await tab(page, /^Shop/).click();
  await page.getByRole('button', { name: /^Sign the lease/ }).click();
  await page.locator('.parts').getByRole('button', { name: 'Events' }).click();
  await expect(page.locator('.events')).toContainText('Nobody yet.');
  const tomorrow = page.locator('.month button').first();
  await tomorrow.click();
  await page.locator('.ads li', { hasText: 'Trade night' }).getByRole('button', { name: 'Plan it' }).click();
  await expect(tomorrow).toContainText('Yours');
  await expect(page.locator('.events .coming')).toContainText('Trade night');
  await page.getByRole('button', { name: '1×' }).click();
  await expect(page.locator('.events .coming li', { hasText: 'Trade night' })).toHaveCount(0, { timeout: 25_000 });
  await page.getByRole('button', { name: 'Pause' }).click();
  await tab(page, 'Progress').click();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await expect(page.locator('.log').getByText(/^Trade night: \d+ people came$/)).toBeVisible();

  const save = JSON.parse(await stored(page)), id = save.nextId + 50;
  save.shop.club.regulars = [{ id, name: 'mall_kid7', taste: { holo: true }, visits: 3, hearts: 2, wish: { product: 'base1-4', cents: 6000, ends: save.hour + 200 } }];
  save.items = [{ id: id + 1, product: 'base1-4', condition: 0.8, cost: 100, arrives: 0 }]; save.shop.asks = []; save.shop.counter.sellers = [];
  await openWith(page, JSON.stringify(save));
  await tab(page, /^Shop/).click();
  await page.locator('.parts').getByRole('button', { name: 'Events' }).click();
  await expect(page.locator('.regulars')).toContainText('Looking for Charizard');
  await page.getByRole('button', { name: 'Sell yours' }).click();
  await expect(page.locator('.wish')).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('Sold to mall_kid7 for $60.00');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('sell single cards from the case, and buy a collection', async ({ page }) => {
  await openRich(page);
  await tab(page, /^Shop/).click();
  await page.getByRole('button', { name: /^Sign the lease for/ }).click();
  const save = JSON.parse(await stored(page));
  save.items = ['base1-4', 'base1-10', 'base1-58'].map((product, i) => ({ id: save.nextId + i, product, condition: 0.7, cost: 100, arrives: 0 }));
  save.nextId += 10;
  save.shop.counter.sellers = [{ id: save.nextId++, from: 'mall_kid7', cards: Array.from({ length: 30 }, () => ({ product: 'base1-58', condition: 0.5 })), shown: 5, cash: 1500, limit: 1200, patience: 3, said: 'Want them all?', ends: save.hour + 40 }];
  await openWith(page, JSON.stringify(save));
  await tab(page, /^Shop/).click();
  const part = (name: RegExp) => page.locator('.parts').getByRole('button', { name });
  await part(/^Case/).click();
  await page.getByRole('button', { name: 'Fill the case' }).click();
  await expect(page.locator('.list .row')).toHaveCount(2);
  await page.getByLabel('$20 and up').selectOption('130');
  await expect(page.locator('.list .row').first()).toContainText('130%');
  await page.locator('.list .row').first().click();
  await page.getByRole('button', { name: 'Take it out of the case' }).click();
  await page.getByRole('button', { name: /^Put it in your shop for/ }).click();
  await page.getByRole('button', { name: 'Close details' }).click();
  await part(/^Offers/).click();
  await expect(page.getByText('+25')).toBeVisible();
  await page.getByRole('button', { name: 'Counter' }).click();
  await page.getByLabel('What you’d pay').fill('13');
  await page.getByRole('button', { name: 'Offer', exact: true }).click();
  await expect(tab(page, /^Inventory 31$/)).toBeVisible();
});

test('a graded card is in a slab with its company’s own label, and takes the same space', async ({ page }) => {
  await page.goto('/');
  await buyFirst(page);
  const save = JSON.parse(await stored(page)), card = { product: 'base1-4', condition: 1, cost: 400, arrives: 0 };
  save.items = [{ ...card, id: 90001 }, { ...card, id: 90002, grade: 9 }, { ...card, id: 90003, grade: 9, by: 'pocket' }, { ...card, id: 90004, grade: 9, by: 'north' }, { ...card, id: 90005, grade: 10, by: 'north', arrives: save.hour + 90 }];
  await openWith(page, JSON.stringify(save));
  await tab(page, /^Inventory/).click();
  for (const name of ['Lanternfish Grading', 'Pocket Slabs', 'Northlight Authentic']) await expect(rows(page).filter({ hasText: `Grade 9, ${name}` })).toHaveCount(1);
  // The three labels are drawn differently, not only in other colours.
  const shapes = await rows(page).locator('.label:not(.small) g').evaluateAll(all => all.map(g => [...g.querySelectorAll('path,circle')].map(e => e.getAttribute('d') ?? 'circle').join()));
  expect(new Set(shapes).size).toBe(3);
  const sizes = await rows(page).locator('.frame').evaluateAll(all => all.map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)].join(); }));
  expect(sizes).toHaveLength(5);
  expect(new Set(sizes).size).toBe(1);
  await rows(page).filter({ hasText: 'Pocket Slabs' }).click();
  await expect(page.locator('.detail').getByRole('img', { name: 'Grade 9, Pocket Slabs' })).toBeVisible();
});

test('auto-buy and auto-sell are set on the Offers page and kept, and the game says market instead of guide', async ({ page }) => {
  await page.goto('/');
  for (const name of ['Market', 'Inventory', 'Progress', 'Offers']) {
    await tab(page, new RegExp(`^${name}`)).click();
    expect(await page.locator('body').innerText()).not.toMatch(/guide/i);
  }
  const buy = page.getByLabel('Auto-buy at'), sell = page.getByLabel('Auto-sell at');
  await expect(buy).toHaveValue('0');
  await buy.selectOption('≤ 85%');
  await sell.selectOption('≥ 110%');
  await page.reload();
  await tab(page, /^Offers/).click();
  await expect(buy).toHaveValue('85');
  await expect(sell).toHaveValue('110');
});

test('cards in the collection have their own tab and no way to be sold', async ({ page }) => {
  await page.goto('/');
  await buyFirst(page);
  const g = JSON.parse(await stored(page));
  g.items = ['base1-4', 'base1-2', 'base1-58', 'base1-pack'].map((product, i) => ({ id: g.nextId + i, product, condition: 1, cost: 100, arrives: 0 }));
  g.nextId += 4;
  await openWith(page, JSON.stringify(g));
  await tab(page, 'Inventory 4').click();
  const parts = page.getByRole('group', { name: 'Parts of your inventory' });
  await rows(page).filter({ hasText: 'Charizard' }).click();
  await page.getByRole('button', { name: 'Keep it in my collection' }).click();
  await expect(page.getByText('It’s in your collection now.')).toBeVisible();
  await expect(page.getByLabel('Your price')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close details' }).click();
  await expect(rows(page).filter({ hasText: 'Charizard' })).toHaveCount(0);

  await parts.getByRole('button', { name: /^Collection/ }).click();
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Add cards' }).click();
  await rows(page).filter({ hasText: 'Blastoise' }).click();
  await page.getByRole('button', { name: 'Keep 1' }).click();
  await expect(rows(page)).toHaveCount(2);

  await page.reload();
  await tab(page, 'Inventory 4').click();
  await expect(rows(page)).toHaveCount(2);
  await rows(page).filter({ hasText: 'Charizard' }).click();
  await page.getByRole('button', { name: 'Take it out of my collection' }).click();
  await expect(page.getByText('It’s out of your collection.')).toBeVisible();
  await expect(page.getByLabel('Your price')).toBeVisible();
});

test('hire someone for the shop, set their limits, and let them go', async ({ page }) => {
  await page.goto('/');
  await buyFirst(page);
  const g = JSON.parse(await stored(page));
  g.sold = 200_000; g.cash = 200_000;
  await openWith(page, JSON.stringify(g));
  await tab(page, 'Shop').click();
  await page.getByRole('button', { name: /^Sign the lease/ }).click();
  await page.getByRole('group', { name: 'Parts of your shop' }).getByRole('button', { name: 'Manage' }).click();
  const seller = page.getByRole('listitem', { name: 'Theo, seller' });
  await expect(page.getByRole('listitem', { name: /clerk|buyer|event host|seller/ })).toHaveCount(4);
  await seller.getByRole('button', { name: 'Hire' }).click();
  await expect(seller).toContainText('Paid for 7 days more');
  await seller.getByLabel('Asks at least').selectOption('80');
  await page.reload();
  await tab(page, 'Shop').click();
  await expect(seller.getByLabel('Asks at least')).toHaveValue('80');
  const name = page.getByLabel('Name of the seller'), renamed = page.getByRole('listitem', { name: 'Ash K, seller' });
  await name.fill('Nobody');
  await name.press('Escape');
  await expect(name).toHaveValue('Theo');
  await name.fill('');
  await name.pressSequentially('Ash K');
  await name.press('Enter');
  await expect(renamed).toBeVisible();
  await page.reload();
  await tab(page, 'Shop').click();
  await renamed.getByRole('button', { name: 'Let go' }).click();
  await expect(renamed.getByRole('button', { name: 'Hire' })).toBeVisible();
});

test('a phone keeps most of its screen for the game', async ({ page }) => {
  test.skip(!isPhone(page), 'phones only');
  await openRich(page);
  const { height } = page.viewportSize()!;
  expect((await page.locator('.list').boundingBox())!.height / height).toBeGreaterThan(0.7);
  expect(await page.getByRole('navigation').getByRole('button').count()).toBeLessThanOrEqual(6);
  // Nothing is cut off in the bottom bar, on narrow phones too.
  for (const width of [320, 360, 375, 390, 430]) {
    await page.setViewportSize({ width, height });
    const [money, date, play, rates] = await Promise.all(['.purse p b', '.date b', '.play', '.rates'].map(async s => (await page.locator(s).first().boundingBox())!));
    expect(Math.max(money.x + money.width, date.x + date.width), `${width} wide`).toBeLessThanOrEqual(play.x);
    expect(rates.x + rates.width, `${width} wide`).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});

test('buttons are big enough for a thumb on every page', async ({ page }) => {
  test.skip(!isPhone(page), 'phones only');
  await openRich(page);
  for (const name of ['Market', 'Auctions', 'Offers', 'Inventory', 'Shop', 'Progress']) {
    await tab(page, new RegExp(`^${name}`)).click();
    const small = await page.locator('main').evaluate(main => [...main.querySelectorAll('button, select')].filter(e => { const b = e.getBoundingClientRect(); return b.height > 1 && b.height < 43.5; }).map(e => e.outerHTML.slice(0, 90)));
    expect(small, name).toEqual([]);
  }
});

test('a hint folds up once the player moves on, and opens again', async ({ page }) => {
  test.skip(!isPhone(page), 'phones only');
  await page.goto('/');
  const hint = page.getByRole('note'), text = hint.locator('p');
  await expect(text).toBeVisible();
  await tab(page, 'Offers').click();
  await expect(text).toBeHidden();
  expect((await hint.boundingBox())!.height).toBeLessThan(50);
  await hint.getByRole('button', { name: /^Read the hint/ }).click();
  await expect(text).toBeVisible();
  await hint.getByRole('button', { name: 'See the shop' }).click();
  await expect(page.locator('.store')).toBeVisible();
});

test('the back button closes a card, then returns to the market', async ({ page }) => {
  await page.goto('/');
  await tab(page, 'Auctions').click();
  await rows(page).first().click();
  const close = page.getByRole('button', { name: 'Close details' });
  await expect(close).toBeVisible();
  // It stays in reach while the details scroll.
  await page.locator('.detail').evaluate(e => e.scrollTo(0, e.scrollHeight));
  await expect(close).toBeInViewport({ ratio: 1 });
  await page.waitForTimeout(100);
  await page.goBack();
  await expect(close).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Auctions' })).toBeVisible();
  await page.waitForTimeout(100);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Online listings' })).toBeVisible();
  // Closing by hand leaves nothing behind in the history.
  const before = await page.evaluate(() => history.state);
  await rows(page).first().click();
  await expect.poll(() => page.evaluate(() => history.state)).not.toEqual(before);
  await close.click();
  await expect.poll(() => page.evaluate(() => history.state)).toEqual(before);
});

test('picking a part of the shop brings it to the top on a phone', async ({ page }) => {
  test.skip(!isPhone(page), 'phones only');
  await openRich(page);
  await tab(page, /^Shop/).click();
  await page.getByRole('button', { name: /^Sign the lease for/ }).click();
  for (const name of ['Shelves', 'Results', 'Manage', 'Stock']) {
    const part = page.locator('.parts').getByRole('button', { name, exact: true });
    await part.click();
    await expect(part).toBeInViewport({ ratio: 1 });
    expect((await part.boundingBox())!.y, name).toBeLessThan(30);
  }
});
