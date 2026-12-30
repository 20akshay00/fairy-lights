import { AndroidBluetooth } from './bluetooth-android.js';
import { WebBluetooth } from './bluetooth-web.js';
import { createChoices, createLevel, createSliders } from './controls.js';
import { Light } from './light.js';
import { LiveChart } from './live-chart.js';
import { PatternEditor } from './pattern-editor.js';
import { MAX_STEP_MS, MIN_STEP_MS, PatternLibrary, copyOf, durationOf, levelsAt, newPattern, shapeOf, toCommands } from './patterns.js';
import { createPicture } from './svg.js';

const SIMPLE_EFFECTS = [
  { name: 'steady', label: 'Steady', hint: 'Always on', wave: 'M2 12H46' },
  { name: 'fade', label: 'Fade', hint: 'Odds and evens cross over', wave: 'M2 20C10 20 14 4 24 4S38 20 46 20' },
  { name: 'alternate', label: 'Alternate', hint: 'Odds, then evens', wave: 'M2 20H13V4H24V20H35V4H46' },
  { name: 'strobe', label: 'Strobe', hint: 'Both flash together', wave: 'M6 20V4M18 20V4M30 20V4M42 20V4' },
];
const MUSIC_EFFECTS = [
  { name: 'music', label: 'Follow loudness', hint: 'Both rise and fall together' },
  { name: 'split', label: 'Bass and treble', hint: 'Evens follow bass, odds treble' },
  { name: 'beats', label: 'Flash on beats', hint: 'Odds and evens take turns' },
];
const EFFECT_LABELS = {
  ...Object.fromEntries([...SIMPLE_EFFECTS, ...MUSIC_EFFECTS].map(({ name, label }) => [name, label])),
  pattern: 'Pattern',
};
const BRIGHTNESS = [
  { name: 'odds', label: 'Odds', min: 0, max: 100, unit: '%' },
  { name: 'evens', label: 'Evens', min: 0, max: 100, unit: '%' },
];
const SIMPLE = [{ name: 'speed', label: 'Speed', min: 0.1, max: 5, step: 0.1, unit: ' per second' }];
const MUSIC = [
  { name: 'fade', label: 'Light fade', min: 50, max: 3000, step: 50, unit: ' ms', initial: 250, hint: 'Higher keeps the lights on longer' },
  { name: 'glow', label: 'Minimum glow', min: 0, max: 100, unit: '%', initial: 10, hint: 'Never fully dark while music plays' },
  { name: 'smoothing', label: 'Smoothing', min: 0, max: 100, unit: '%', initial: 40, hint: 'Higher is gentler, lower is snappier' },
];
const MORE_MUSIC = [
  { name: 'sensitivity', label: 'Beat sensitivity', min: 0, max: 100, unit: '%', initial: 60, hint: 'Only for "Flash on beats"' },
  { name: 'bassgate', label: 'Ignore bass below', min: 0, max: 30, step: 0.5, unit: ' mV', initial: 1, hint: 'Raise it if the lights react to silence' },
  { name: 'treblegate', label: 'Ignore treble below', min: 0, max: 30, step: 0.5, unit: ' mV', initial: 0, hint: 'Only for "Bass and treble"' },
  { name: 'basslow', label: 'Bass: lowest sound', min: 20, max: 200, step: 5, unit: ' Hz', initial: 30 },
  { name: 'basshigh', label: 'Bass: highest sound', min: 80, max: 450, step: 10, unit: ' Hz', initial: 340 },
];
const STEP = [
  { name: 'ms', label: 'Length', min: MIN_STEP_MS, max: 3000, step: 10, unit: ' ms' },
  { name: 'odds', label: 'Odds', min: 0, max: 100, unit: '%' },
  { name: 'evens', label: 'Evens', min: 0, max: 100, unit: '%' },
];
const MESSAGE_MS = 5000;
const APK_URL = 'fairy-lights.apk';
const PATTERN_SEND_DELAY_MS = 150;

const $ = (id) => document.getElementById(id);
const isAndroidApp = AndroidBluetooth.isSupported;
const bluetooth = isAndroidApp ? new AndroidBluetooth() : new WebBluetooth();
const light = new Light(bluetooth);
const library = new PatternLibrary();
const editor = new PatternEditor($('pattern-canvas'));
const chart = new LiveChart($('sound-chart'));
let isOn = false;
let effect = 'steady';
let openTab = 'lights';
let pattern = copyOf(library.all[0] ?? newPattern());
let lastReading = null;

// ---- Messages ----

// A brief message at the bottom of the screen.
let messageTimer;
function say(text, isProblem = false) {
  $('message').textContent = text;
  $('message').classList.toggle('problem', isProblem);
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => { $('message').textContent = ''; }, MESSAGE_MS);
}

// A lasting message under the Connect button, with an optional link. Empty text removes it.
function showNotice(text, link) {
  $('notice').textContent = text;
  if (link) $('notice').append(' ', Object.assign(document.createElement('a'), link));
  $('notice').hidden = !text;
}

// ---- Sending changes ----

const setNumber = (name, value) => light.send(name, `${name} ${value}`);

const brightness = createSliders($('brightness'), BRIGHTNESS, (name, value) => {
  const names = $('link-brightness').checked ? ['odds', 'evens'] : [name];
  for (const each of names) {
    brightness[each].value = value;
    setNumber(each, value);
  }
}, createLevel);
const simple = createSliders($('simple-sliders'), SIMPLE, setNumber);
const music = {
  ...createSliders($('music-sliders'), MUSIC, setNumber),
  ...createSliders($('more-music-sliders'), MORE_MUSIC, setNumber),
};
const numberSliders = { ...brightness, ...simple, ...music };

function setPower(on) {
  showPower(on);
  light.send('power', on ? 'on' : 'off');
}

// Choosing something to play also switches the light on.
function chooseEffect(name) {
  if (!isOn && light.state === 'connected') setPower(true);
  showEffect(name);
  if (name === 'pattern') sendPattern();
  light.send('effect', `effect ${name}`);
}

let patternTimer;
function sendPatternSoon() {
  clearTimeout(patternTimer);
  patternTimer = setTimeout(sendPattern, PATTERN_SEND_DELAY_MS);
}
const sendPattern = () => light.send('pattern', ...toCommands(editor.steps));

// ---- Tabs and effects ----

// Tabs only change what is on screen; the lights keep playing.
function showTab(tab) {
  openTab = tab;
  for (const button of document.querySelectorAll('[data-tab]')) {
    const isOpen = button.dataset.tab === tab;
    button.setAttribute('aria-selected', isOpen);
    $(button.getAttribute('aria-controls')).hidden = !isOpen;
  }
}

function showEffect(name) {
  effect = name;
  for (const button of document.querySelectorAll('[data-choice]')) button.setAttribute('aria-pressed', button.dataset.choice === name);
  $('play-pattern').hidden = name === 'pattern';
}

createChoices($('simple-effects'), SIMPLE_EFFECTS, chooseEffect);
createChoices($('music-effects'), MUSIC_EFFECTS, chooseEffect);
for (const button of document.querySelectorAll('[data-tab]')) {
  button.addEventListener('click', () => {
    showTab(button.dataset.tab);
    scrollTo(0, 0);
  });
}

$('reset-music').addEventListener('click', () => {
  for (const { name, initial } of [...MUSIC, ...MORE_MUSIC]) {
    music[name].value = initial;
    setNumber(name, initial);
  }
});

// ---- Power, connection and saving ----

function showPower(on) {
  isOn = on;
  $('power').textContent = on ? 'Turn off' : 'Turn on';
  $('power').classList.toggle('primary', !on);
}

$('power').addEventListener('click', () => setPower(!isOn));

$('keep').addEventListener('click', () => light.send('save', 'save'));

$('connect').addEventListener('click', async () => {
  if (light.state !== 'disconnected') return light.disconnect();
  showNotice('');
  try {
    await light.connect();
  } catch (error) {
    const wasCancelled = error.name === 'NotFoundError';
    if (!wasCancelled) showNotice(`Could not connect. Check that the lights have power and that no other device is connected to them, then try again. (${error.message})`);
  }
});

const CONNECTION_TEXT = {
  disconnected: ['Not connected', 'Connect'],
  connecting: ['Connecting…', 'Cancel'],
  connected: ['Connected', 'Disconnect'],
  reconnecting: ['Connection lost. Reconnecting…', 'Cancel'],
};

light.addEventListener('connection', ({ detail: state }) => {
  const [status, action] = CONNECTION_TEXT[state];
  $('header').dataset.state = state;
  $('connection-status').textContent = status;
  $('connect').textContent = action;
  $('connect').classList.toggle('primary', state === 'disconnected');
  $('power').disabled = $('keep').disabled = state !== 'connected';
  if (state !== 'connected') {
    lastReading = null;
    chart.clear();
  }
});

light.addEventListener('settings', ({ detail }) => {
  showPower(detail.power === 'on');
  showEffect(detail.effect);
  for (const [name, slider] of Object.entries(numberSliders)) if (name in detail) slider.value = detail[name];
  $('link-brightness').checked = detail.odds === detail.evens;
  if (detail.effect === 'pattern') say('The light is playing its own pattern. Editing or opening one here replaces it.');
});
light.addEventListener('saved', ({ detail: worked }) => say(worked ? 'Kept. The light will start this way after a power cut.' : 'The light could not save its settings.', !worked));
light.addEventListener('problem', ({ detail }) => say(detail, true));
light.addEventListener('live', ({ detail }) => {
  lastReading = detail;
  chart.add(detail);
});

// ---- Patterns ----

const stepSliders = createSliders($('step-sliders'), STEP, (name, value) => editor.update({ [name]: value }));
for (const { input } of Object.values(stepSliders)) input.addEventListener('pointerdown', () => editor.remember());
for (const { input } of Object.values(stepSliders)) input.addEventListener('keydown', () => editor.remember());

function showStep() {
  $('step-title').textContent = `Step ${editor.selected + 1} of ${editor.steps.length}`;
  stepSliders.ms.input.max = Math.min(MAX_STEP_MS, Math.max(3000, editor.step.ms));
  for (const [name, slider] of Object.entries(stepSliders)) slider.value = editor.step[name];
  $('step-glide').checked = editor.step.glide;
  $('add-step').disabled = !editor.canAdd;
  $('delete-step').disabled = editor.steps.length === 1;
  $('undo').disabled = !editor.canUndo;
}

function openPattern(next) {
  pattern = copyOf(next);
  $('pattern-name').value = pattern.name;
  editor.open(pattern.steps);
  showSavedPatterns();
}

function playPattern(next) {
  openPattern(next);
  chooseEffect('pattern');
}

const PREVIEW = { width: 190, height: 32 };

function showSavedPatterns() {
  $('saved-patterns').replaceChildren(...library.all.map((saved) => {
    const button = Object.assign(document.createElement('button'), { className: 'pattern' });
    const name = Object.assign(document.createElement('span'), { textContent: saved.name });
    name.append(Object.assign(document.createElement('small'), { textContent: `${+(durationOf(saved.steps) / 1000).toFixed(1)} seconds` }));
    button.append(name, createPicture('0 0 190 76', [
      { d: shapeOf(saved.steps, 'odds', { ...PREVIEW, top: 4 }), className: 'shape-odds' },
      { d: shapeOf(saved.steps, 'evens', { ...PREVIEW, top: 40 }), className: 'shape-evens' },
    ]));
    button.setAttribute('aria-current', saved.id === pattern.id);
    button.addEventListener('click', () => playPattern(saved));
    const item = document.createElement('li');
    item.append(button);
    return item;
  }));
  $('delete-pattern').disabled = !library.all.some(({ id }) => id === pattern.id);
}

// The pattern as it is in the editor, saved or not.
const editedPattern = () => ({ ...pattern, name: $('pattern-name').value.trim() || 'Unnamed', steps: copyOf(editor.steps) });

editor.addEventListener('select', showStep);
editor.addEventListener('change', () => {
  showStep();
  if (effect === 'pattern') sendPatternSoon();
});
$('step-glide').addEventListener('change', ({ target }) => {
  editor.remember();
  editor.update({ glide: target.checked });
});
$('previous-step').addEventListener('click', () => editor.select(editor.selected - 1));
$('next-step').addEventListener('click', () => editor.select(editor.selected + 1));
$('add-step').addEventListener('click', () => editor.addStep());
$('delete-step').addEventListener('click', () => editor.deleteStep());
$('undo').addEventListener('click', () => editor.undo());
$('play-pattern').addEventListener('click', () => chooseEffect('pattern'));
$('new-pattern').addEventListener('click', () => playPattern(newPattern()));
$('save-pattern').addEventListener('click', () => {
  pattern = editedPattern();
  library.save(pattern);
  $('pattern-name').value = pattern.name;
  showSavedPatterns();
  say(`Saved "${pattern.name}" ${isAndroidApp ? 'in this app' : 'in this browser'}.`);
});
$('copy-pattern').addEventListener('click', () => {
  const original = editedPattern();
  const copy = { ...original, id: crypto.randomUUID(), name: `${original.name} copy`.slice(0, 40) };
  library.save(copy);
  openPattern(copy);
  say(`You are now editing "${copy.name}".`);
});
$('delete-pattern').addEventListener('click', () => {
  if (!confirm(`Delete "${pattern.name}"?`)) return;
  library.remove(pattern.id);
  openPattern(library.all[0] ?? newPattern());
});

$('export-patterns').addEventListener('click', () => {
  if (isAndroidApp) return window.AndroidLight.saveFile('led-patterns.json', library.toFile());
  const url = URL.createObjectURL(new Blob([library.toFile()], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: 'led-patterns.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$('import-patterns').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', async ({ target }) => {
  const [file] = target.files;
  target.value = '';
  if (!file) return;
  try {
    const count = library.addFromFile(await file.text());
    showSavedPatterns();
    say(`Added ${count} pattern${count === 1 ? '' : 's'}.`);
  } catch (error) {
    say(`Could not import: ${error.message}`, true);
  }
});

// ---- Drawing ----

const prefersStillness = matchMedia('(prefers-reduced-motion: reduce)');

// What the lights would show now, for when none is connected.
function previewLevels(now) {
  const { odds, evens } = previewEffect(now);
  return { odds: (odds * brightness.odds.value) / 100, evens: (evens * brightness.evens.value) / 100 };
}

function previewEffect(now) {
  if (effect === 'pattern') return levelsAt(editor.steps, now);
  if (prefersStillness.matches || effect === 'steady') return { odds: 100, evens: 100 };
  const cycle = ((now / 1000) * simple.speed.value) % 1;
  const isFirstHalf = cycle < 0.5;
  if (effect === 'alternate') return isFirstHalf ? { odds: 100, evens: 0 } : { odds: 0, evens: 100 };
  if (effect === 'strobe') return isFirstHalf ? { odds: 100, evens: 100 } : { odds: 0, evens: 0 };
  const odds = 50 + 50 * Math.cos(cycle * 2 * Math.PI);
  return { odds, evens: 100 - odds };
}

function micStatus() {
  if (!lastReading) return ['Connect to see what the mic hears.', false];
  const volts = (lastReading.micLevel / 1000).toFixed(2);
  if (lastReading.micLevel < 300) return [`The mic's level is too low (${volts} V). Turn its screw until it reads 1 to 2 V.`, true];
  if (lastReading.micLevel > 2700) return [`The mic's level is too high (${volts} V). Turn its screw until it reads 1 to 2 V.`, true];
  return [`Mic level ${volts} V, good. Dashed: ignored below. ▼: a beat.`, false];
}

function drawFrame(now) {
  const isPreviewing = light.state !== 'connected';
  editor.playheadMs = isPreviewing ? now : null;
  if (openTab === 'pattern') editor.draw();
  if (openTab === 'music') {
    chart.draw({ bass: music.bassgate.value, treble: music.treblegate.value });
    $('bass-value').textContent = lastReading ? `${lastReading.bass.toFixed(1)} mV` : '';
    $('treble-value').textContent = lastReading ? `${lastReading.treble.toFixed(1)} mV` : '';
    const [text, isProblem] = micStatus();
    if ($('mic-status').textContent !== text) $('mic-status').textContent = text;
    $('mic-status').classList.toggle('problem', isProblem);
  }
  const glow = lastReading ?? (isPreviewing ? previewLevels(now) : { odds: 0, evens: 0 });
  for (const [name, level] of Object.entries(brightness)) level.showGlow(glow[name]);
  const caption = isPreviewing ? 'Preview. Connect to control the real lights.' : isOn ? `Playing: ${EFFECT_LABELS[effect] ?? effect}` : 'Your lights are off';
  if ($('lights-caption').textContent !== caption) $('lights-caption').textContent = caption;
  requestAnimationFrame(drawFrame);
}

// ---- Start ----

for (const { name, initial } of [...MUSIC, ...MORE_MUSIC]) music[name].value = initial;
for (const slider of Object.values(brightness)) slider.value = 100;
simple.speed.value = 0.5;
showEffect('steady');
showTab(openTab);
openPattern(pattern);
checkBluetooth();
setUpInstalling();
requestAnimationFrame(drawFrame);

async function checkBluetooth() {
  if (!isAndroidApp && !WebBluetooth.isSupported) {
    $('connect').disabled = true;
    if (/Android/.test(navigator.userAgent)) {
      return showNotice('This browser cannot use Bluetooth. Use the app instead, or open this page in Chrome.', { href: APK_URL, textContent: 'Download the Android app' });
    }
    const isApple = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    showNotice(isApple
      ? 'iPhone and iPad browsers cannot use Bluetooth. Open this page in Chrome on an Android phone or a computer.'
      : 'This browser cannot use Bluetooth. Open this page in Chrome or Edge, on Android or a computer.');
  } else if (!await bluetooth.isAvailable()) {
    showNotice('Bluetooth is off or not available on this device. Turn it on, then press Connect.');
  }
}

// Stores the page for offline use, and offers to install it where the browser allows that.
function setUpInstalling() {
  if (isAndroidApp) return;
  navigator.serviceWorker?.register('service-worker.js').catch(() => {}); // The page works without it.
  let installPrompt;
  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    $('install').hidden = false;
  });
  $('install').addEventListener('click', () => installPrompt?.prompt());
  addEventListener('appinstalled', () => { $('install').hidden = true; });
}
