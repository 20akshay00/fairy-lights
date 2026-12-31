// Uses the dashboard in Chrome with a pretend light. The tests continue from one
// another on the same page, as a person would, so their order matters.

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';
import { installFakeLight } from './fake-light.js';
import { serveDashboard } from './server.js';

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true };
const FIREFOX_ON_ANDROID = 'Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0';

let server, browser, context, page;
const pageErrors = [];

before(async () => {
  server = await serveDashboard();
  browser = await chromium.launch({ channel: 'chrome' });
  context = await browser.newContext(PHONE);
  page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && pageErrors.push(message.text()));
  page.on('dialog', (dialog) => dialog.accept());
  await page.addInitScript(installFakeLight);
  await page.goto(server.url);
});

after(async () => {
  await browser?.close();
  server?.stop();
});

// ---- Helpers ----

const text = (selector) => page.textContent(selector);
const isPressed = (effect) => page.getAttribute(`[data-choice=${effect}]`, 'aria-pressed');
const stepLevels = (commands, lane) => commands.filter((line) => line.startsWith('step')).map((line) => +line.split(' ')[lane === 'odds' ? 2 : 3]);

// The commands the light got since the last call, once they stop arriving.
async function received(quietMs = 300) {
  await page.waitForTimeout(quietMs);
  return page.evaluate(() => window.fakeLight.received.splice(0));
}

const slide = (selector, ...values) => page.locator(`${selector} input`).evaluate((input, all) => {
  for (const value of all) {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
}, values);

async function drag(from, to) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 12 });
  await page.mouse.up();
}

// ---- Connection and lights ----

test('connects and shows the settings on the light', async () => {
  assert.equal(await text('#connection-status'), 'Not connected');
  await page.click('#connect');
  const commands = await received(700);
  assert.ok(commands.includes('settings') && commands.includes('live on'));
  assert.equal(await text('#connection-status'), 'Connected');
  assert.equal(await isPressed('music'), 'true');
  assert.equal(await text('#lights-caption'), 'Your lights are off');
});

test('switches on and off', async () => {
  await page.click('#power');
  assert.deepEqual(await received(), ['on']);
  await page.click('#power');
  assert.deepEqual(await received(), ['off']);
});

test('changing tabs leaves the lights alone', async () => {
  await page.click('#tab-music');
  assert.deepEqual(await received(), []);
});

test('choosing an effect switches the light on', async () => {
  await page.click('[data-choice=split]');
  assert.deepEqual(await received(), ['on', 'effect split']);
  assert.equal(await text('#power'), 'Turn off');
});

test('sends music settings', async () => {
  await slide('#music-sliders [data-name=fade]', 900);
  assert.deepEqual(await received(), ['fade 900']);
});

test('moving a slider fast sends only a few values, ending on the last', async () => {
  await slide('#brightness [data-name=odds]', ...Array.from({ length: 61 }, (_, value) => value));
  const commands = await received();
  assert.ok(commands.length < 8, `sent ${commands.length}`);
  assert.ok(commands.includes('odds 60') && commands.includes('evens 60'));
});

test('dragging a brightness block sets both groups', async () => {
  await page.click('#tab-lights');
  const { x, y, height } = await page.locator('#brightness [data-name=evens] .block').boundingBox();
  await drag([x + 40, y + height - 5], [x + 40, y + height * 0.25]);
  const commands = await received();
  assert.ok(commands.includes('odds 75') && commands.includes('evens 75'), commands.join());
});

test('warns when the microphone level is wrong', async () => {
  await page.click('#tab-music');
  await page.evaluate(() => { window.fakeLight.micLevel = 0; });
  await page.waitForTimeout(200);
  assert.match(await text('#mic-status'), /too low/);
  await page.evaluate(() => { window.fakeLight.micLevel = 1400; });
});

test('tunes to a quiet room, ignoring single spikes', async () => {
  await page.evaluate(() => { window.fakeLight.quietRoom = [2, 3]; });
  await page.click('#tune');
  assert.match(await text('#tune'), /Stay quiet/);
  assert.ok(await page.isDisabled('#tune'));
  const commands = await received(6800);
  assert.deepEqual(commands, ['bassgate 3', 'treblegate 4.5']);
  assert.match(await text('#message'), /^Tuned/);
});

test('refuses to tune to a loud room or a wrong microphone level', async () => {
  await page.evaluate(() => { window.fakeLight.quietRoom = [2, 60]; });
  await page.click('#tune');
  assert.deepEqual(await received(6800), []);
  assert.match(await text('#message'), /too loud/);
  await page.evaluate(() => { window.fakeLight.micLevel = 0; });
  await page.waitForTimeout(200);
  await page.click('#tune');
  assert.deepEqual(await received(), []);
  assert.match(await text('#message'), /too low/);
  await page.evaluate(() => Object.assign(window.fakeLight, { micLevel: 1400, quietRoom: null }));
});

// ---- Patterns ----

test('choosing a saved pattern plays it', async () => {
  await page.click('#tab-pattern');
  assert.ok(await page.isVisible('#play-pattern'));
  assert.deepEqual(await received(), []);
  await page.locator('.pattern').nth(2).click();
  const commands = await received();
  assert.equal(commands[0], 'pattern new');
  assert.equal(commands.at(-1), 'effect pattern');
});

test('drawing changes the steps, and undo reverses it', async () => {
  await page.click('#new-pattern');
  await received();
  await page.locator('#pattern-canvas').scrollIntoViewIfNeeded();
  const { x, y, width } = await page.locator('#pattern-canvas').boundingBox();
  await drag([x + 10, y + 88], [x + width - 10, y + 20]);
  const drawn = await received(500);
  const [first, , , last] = stepLevels(drawn, 'odds').slice(-4);
  assert.ok(first < last && last >= 70, drawn.join());
  assert.equal(drawn.at(-1), 'pattern done 4');

  await page.click('#undo');
  assert.deepEqual(stepLevels(await received(), 'odds').slice(-4), [100, 0, 100, 0]);
});

test('adds a step that glides', async () => {
  await page.click('#add-step');
  await page.check('#step-glide');
  const commands = await received();
  assert.equal(commands.at(-1), 'pattern done 5');
  assert.ok(commands.some((line) => line.endsWith('glide')));
});

test('saves, copies and deletes patterns', async () => {
  await page.fill('#pattern-name', 'My <b>test</b>');
  await page.click('#save-pattern');
  assert.equal(await page.locator('.pattern').count(), 4);
  await page.click('#copy-pattern');
  assert.equal(await page.inputValue('#pattern-name'), 'My <b>test</b> copy');
  assert.equal(await page.locator('.pattern').count(), 5);
  await page.click('#delete-pattern');
  assert.equal(await page.locator('.pattern').count(), 4);
});

test('keeps the settings after power-off', async () => {
  await page.click('#keep');
  assert.ok((await received()).includes('save'));
  assert.match(await text('#message'), /^Kept/);
});

// ---- Losing the connection and reloading ----

test('reconnects after losing the light', async () => {
  await page.evaluate(() => window.fakeLight.drop());
  assert.match(await text('#connection-status'), /Reconnecting/);
  await page.waitForTimeout(1000);
  assert.equal(await text('#connection-status'), 'Connected');
});

test('saved patterns survive a reload, and their names are plain text', async () => {
  await page.reload();
  await page.click('#tab-pattern');
  assert.equal(await page.locator('.pattern', { hasText: 'My <b>test</b>' }).count(), 1);
});

test('imports patterns and rejects bad files', async () => {
  const importFile = async (patterns) => {
    await page.setInputFiles('#import-file', { name: 'patterns.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ patterns })) });
    await page.waitForTimeout(200);
    return page.locator('.pattern').count();
  };
  const count = await page.locator('.pattern').count();
  assert.equal(await importFile([{ name: 'Good', steps: [{ ms: 100, odds: 1, evens: 2 }] }]), count + 1);
  assert.equal(await importFile([{ name: 'Bad', steps: [{ ms: -5 }] }]), count + 1);
  assert.match(await text('#message'), /^Could not import/);
});

test('exports patterns that can be imported again', async () => {
  await page.click('text=Move patterns between devices');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#export-patterns')]);
  const count = await page.locator('.pattern').count();
  await page.setInputFiles('#import-file', await download.path());
  await page.waitForTimeout(200);
  assert.equal(await page.locator('.pattern').count(), 2 * count);
});

test('fits a phone screen without scrolling sideways', async () => {
  for (const tab of ['lights', 'music', 'pattern']) {
    await page.click(`#tab-${tab}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), tab);
  }
});

test('reports no errors on the page', () => assert.deepEqual(pageErrors, []));

// ---- Other browsers, and no internet ----

test('offers the Android app where Bluetooth is missing', async () => {
  const firefox = await browser.newContext({ ...PHONE, userAgent: FIREFOX_ON_ANDROID, serviceWorkers: 'block' });
  const visit = await firefox.newPage();
  await visit.addInitScript(() => { delete Navigator.prototype.bluetooth; });
  await visit.goto(server.url);
  assert.match(await visit.textContent('#notice'), /cannot use Bluetooth/);
  assert.equal(await visit.getAttribute('#notice a', 'href'), 'fairy-lights.apk');
  await firefox.close();
});

// Last, because it stops the server. Fails if service-worker.js misses a file.
test('opens and connects without internet', async () => {
  const fresh = await browser.newContext(PHONE);
  const visit = await fresh.newPage();
  await visit.addInitScript(installFakeLight);
  await visit.goto(server.url);
  await visit.evaluate(() => navigator.serviceWorker.ready);
  server.stop();
  await fresh.setOffline(true);
  await visit.reload();
  await visit.click('#connect', { timeout: 5000 });
  await visit.waitForTimeout(700);
  assert.equal(await visit.textContent('#connection-status'), 'Connected');
  assert.ok(await visit.evaluate(async () => (await document.fonts.load("16px 'Familjen Grotesk'")).length > 0));
  await fresh.close();
});
