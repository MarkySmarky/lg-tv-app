// Themes: chosen on their own screen from Settings, applied at once, there from the first paint next time.
import { test, expect, press } from './fixtures.mjs';

const THEMES = ['Sunset', 'Signal', 'Ocean', 'Aurora', 'Velvet', 'Black', 'Daylight'];
const html = (page) => page.locator('html');
const title = (page) => page.locator('.screen:visible h1');
const focused = (page) => page.locator('.screen:visible .focused');
const inUse = (page) => page.locator('.themes-screen .tile', { has: page.locator('.badge') }).locator('.name');
const colour = (page, sel, prop = 'color') => page.locator(sel).first().evaluate((el, p) => getComputedStyle(el)[p], prop);
// How light a colour is, 0 to 255.
const lightness = (rgb) => { const [r, g, b] = rgb.match(/[\d.]+/g).map(Number); return (r + g + b) / 3; };

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.home .focused')).toHaveCount(1);
});

async function openThemes(page) {
  await page.evaluate(() => App.ctx.goSection('settings'));
  const at = page.locator('.screen:visible .setting.focused .sname');
  for (let i = 0; i < 40 && await at.textContent() !== 'Theme'; i++) await press(page, 'ArrowDown');
  await press(page, 'Enter');
  await expect(title(page)).toHaveText('Theme');
}

test('the app starts in Sunset, and the Theme screen shows all seven with the one in use focused', async ({ page }) => {
  await expect(html(page)).toHaveClass('theme-sunset');
  await openThemes(page);
  await expect(page.locator('.themes-screen .tile .name')).toHaveText(THEMES);
  await expect(focused(page)).toContainText('Sunset');
  await expect(inUse(page)).toHaveText(['Sunset']);
});

test('each card has room for its name, its description and the check mark', async ({ page }) => {
  await openThemes(page);
  const cut = await page.locator('.themes-screen .tile').evaluateAll((tiles) => tiles.flatMap((t) => {
    const box = t.getBoundingClientRect(), hints = document.getElementById('hints').getBoundingClientRect();
    return [...t.querySelectorAll('.name, .sub, .badge')].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.bottom > box.bottom || r.bottom > hints.top || r.right > box.right;
    }).map((e) => e.className + ' of ' + t.textContent);
  }));
  expect(cut).toEqual([]);
});

test('OK applies a theme at once, the focus stays, and it is there after a restart', async ({ page }) => {
  await openThemes(page);
  await press(page, 'ArrowRight', 'ArrowRight', 'Enter');
  await expect(html(page)).toHaveClass('theme-ocean');
  await expect(inUse(page)).toHaveText(['Ocean']);
  await expect(focused(page)).toContainText('Ocean');
  await press(page, 'Escape');
  await expect(title(page)).toHaveText('Settings');
  await expect(page.locator('.setting.focused .sval')).toHaveText('Ocean');
  await page.reload();
  await expect(html(page)).toHaveClass('theme-ocean');
  await openThemes(page);
  await expect(focused(page)).toContainText('Ocean');
});

test('every theme can be reached with the arrows and chosen', async ({ page }) => {
  await openThemes(page);
  for (const [name, ...keys] of [['Signal', 'ArrowRight'], ['Ocean', 'ArrowRight'], ['Daylight', 'ArrowDown'], ['Black', 'ArrowLeft'], ['Velvet', 'ArrowLeft'], ['Sunset', 'ArrowUp'], ['Aurora', 'ArrowRight', 'ArrowRight', 'ArrowRight']]) {
    await press(page, ...keys, 'Enter');
    await expect(html(page)).toHaveClass('theme-' + name.toLowerCase());
    await expect(inUse(page)).toHaveText([name]);
  }
});

test('moving over the cards changes nothing; Left on the first one opens the menu', async ({ page }) => {
  await openThemes(page);
  await press(page, 'ArrowRight', 'ArrowDown');
  await expect(html(page)).toHaveClass('theme-sunset');
  await press(page, 'ArrowLeft', 'ArrowUp', 'ArrowLeft');
  await expect(page.locator('.menu')).toHaveClass(/open/);
});

test('each card shows its own colours, whatever the theme in use', async ({ page }) => {
  await openThemes(page);
  const cards = () => page.locator('.tmock').evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
  const before = await cards();
  expect(new Set(before).size).toBe(7);
  await press(page, 'ArrowRight', 'ArrowRight', 'ArrowDown', 'Enter');      // Daylight
  expect(await cards()).toEqual(before);
});

test('the saved theme is set before the page draws anything', async ({ page }) => {
  await page.evaluate(() => App.ctx.store.setChoice('theme', 'velvet'));
  await page.addInitScript(() => {
    new MutationObserver((_, o) => { if (document.body) { window.__atBody = document.documentElement.className; o.disconnect(); } })
      .observe(document, { childList: true, subtree: true });
  });
  await page.reload();
  expect(await page.evaluate(() => window.__atBody)).toBe('theme-velvet');
});

test('Daylight is light everywhere but around a picture', async ({ page }) => {
  await page.evaluate(() => { App.ctx.store.setChoice('theme', 'daylight'); App.Theme.apply('daylight'); });
  expect(lightness(await colour(page, 'body', 'backgroundColor'))).toBeGreaterThan(200);
  expect(lightness(await colour(page, '.hero-hi'))).toBeLessThan(80);
  await page.evaluate(() => App.ctx.openList('country', 'IL'));
  await expect(page.locator('.pstate')).toHaveClass(/playing/);
  expect(lightness(await colour(page, '.pstate'))).toBeGreaterThan(200);     // text over the picture
  expect(lightness(await colour(page, '#video', 'backgroundColor'))).toBeLessThan(40);
  await press(page, 'ArrowDown', 'ArrowDown', 'Enter');                      // Gone TV never plays
  await expect(page.locator('.player .state')).toHaveClass(/offair/, { timeout: 10000 });
  expect(lightness(await colour(page, '.player .msg'))).toBeGreaterThan(200);
  expect(lightness(await colour(page, '.player .obtn.focused', 'backgroundColor'))).toBeGreaterThan(200);
  expect(lightness(await colour(page, '#hints'))).toBeGreaterThan(120);
});

test('Black and Signal have no background light, and the setting says so', async ({ page }) => {
  for (const [id, name] of [['black', 'Black'], ['signal', 'Signal']]) {
    await page.evaluate((t) => { App.ctx.goSection('home'); App.ctx.store.setChoice('theme', t); App.Theme.apply(t); }, id);
    expect(await page.locator('.screen.home').evaluate((el) => getComputedStyle(el, '::before').display)).toBe('none');
    await page.evaluate(() => App.ctx.goSection('settings'));
    const line = page.locator('.setting', { has: page.locator('.sname', { hasText: 'Background light' }) });
    await expect(line.locator('.sval')).toHaveText('Off in ' + name);
    await line.click();
    await expect(page.locator('#toast')).toHaveText('The ' + name + ' theme has no background light');
    expect(await page.evaluate(() => App.ctx.store.choice('light'))).toBe('sun');   // left as it was
  }
});

test('nothing on the Theme screen animates by itself', async ({ page }) => {
  await openThemes(page);
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test('a theme that also changes the Home layout says so: in words, in its picture and in the hints', async ({ page }) => {
  await page.evaluate(() => App.ctx.openThemes());
  const signal = page.locator('.themes-screen .tile', { hasText: 'Signal' });
  await expect(signal.locator('.sub')).toHaveText('Also changes the Home layout');
  await expect(page.locator('.tmock.tm-stage')).toHaveCount(1);          // only this one is drawn differently
  await expect(page.locator('#hints')).toContainText('Use this theme');
  await expect(page.locator('#hints')).not.toContainText('layout');
  await page.keyboard.press('ArrowRight');
  await expect(signal).toHaveClass(/focused/);
  await expect(page.locator('#hints')).toContainText('Use this theme and Home layout');
});

test("the app's icon wears the theme's colours, the same on the loading screen, in the menu and on Signal's Home", async ({ page }) => {
  const icons = () => page.locator('.app-icon').evaluateAll((all) => all.map((el) => ({
    in: el.parentElement.className.split(' ')[0],
    colours: [null, '::before', '::after'].map((part) => { const s = getComputedStyle(el, part); return s.backgroundColor + s.backgroundImage; }).join(' '),
  })));
  const looks = new Set();
  for (const t of THEMES.map((n) => n.toLowerCase())) {
    await page.evaluate((id) => { App.ctx.store.setChoice('theme', id); App.Theme.apply(id); App.ctx.goSection('settings'); App.ctx.goSection('home'); }, t);
    const all = await icons();
    expect(all.map((i) => i.in), t).toEqual(expect.arrayContaining(['splash-glass', 'menu-logo'].concat(t === 'signal' ? ['screen'] : [])));
    expect(new Set(all.map((i) => i.colours)).size, t + ': every icon looks the same').toBe(1);
    looks.add(all[0].colours);
  }
  expect(looks.size).toBeGreaterThanOrEqual(6);                            // Signal and Sunset may share the original icon
  expect(await page.locator('img[src="largeIcon.png"]').count()).toBe(0);
});
