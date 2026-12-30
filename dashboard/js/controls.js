// Builds the page's sliders and choice buttons from descriptions of them.

import { createPicture } from './svg.js';

const LAMP = 'M48 30a18 18 0 1 0 .1 0zM48 18V6M27 27l-8-8M69 27l8-8M18 48H6M78 48h12';

// The parts every slider shares. setting: {name, label, min, max, step, unit, hint}.
function createRange(setting, className, onInput) {
  const element = document.createElement('label');
  element.className = className;
  element.dataset.name = setting.name;
  const input = Object.assign(document.createElement('input'), { type: 'range', min: setting.min, max: setting.max, step: setting.step ?? 1 });
  const output = document.createElement('output');
  const show = () => {
    output.textContent = `${+input.value}${setting.unit ?? ''}`;
    element.style.setProperty('--fill', `${(100 * (input.value - input.min)) / (input.max - input.min)}%`);
  };
  input.addEventListener('input', () => {
    show();
    onInput(setting.name, +input.value);
  });
  return {
    element,
    input,
    output,
    get value() { return +input.value; },
    set value(value) {
      input.value = value;
      show();
    },
  };
}

// onInput gets (name, value) as the slider moves.
export function createSlider(setting, onInput) {
  const slider = createRange(setting, 'slider', onInput);
  slider.element.append(setting.label, slider.output, slider.input);
  if (setting.hint) slider.element.append(Object.assign(document.createElement('small'), { textContent: setting.hint }));
  return slider;
}

// A tall block to drag up and down, with a lamp that glows as brightly as the real light.
export function createLevel(setting, onInput) {
  const level = createRange(setting, 'level', onInput);
  const block = Object.assign(document.createElement('span'), { className: 'block' });
  const lamp = createPicture('0 0 96 96', [{ d: LAMP }]);
  block.append(Object.assign(document.createElement('span'), { className: 'fill' }), lamp, level.input);
  level.element.append(setting.label, level.output, block);

  const follow = ({ clientY }) => {
    const { bottom, height } = block.getBoundingClientRect();
    level.input.value = setting.min + ((bottom - clientY) / height) * (setting.max - setting.min);
    level.input.dispatchEvent(new Event('input'));
  };
  block.addEventListener('pointerdown', (event) => {
    block.setPointerCapture(event.pointerId);
    follow(event);
  });
  block.addEventListener('pointermove', (event) => {
    if (block.hasPointerCapture(event.pointerId)) follow(event);
  });

  level.showGlow = (percent) => { lamp.style.opacity = percent / 100; };
  return level;
}

// Returns {name: slider} for a list of settings, added to the container.
export function createSliders(container, settings, onInput, create = createSlider) {
  return Object.fromEntries(settings.map((setting) => {
    const slider = create(setting, onInput);
    container.append(slider.element);
    return [setting.name, slider];
  }));
}

// choice: {name, label, hint, wave}. A wave is a small picture, for when it says more than a hint.
export function createChoices(container, choices, onChoose) {
  for (const { name, label, hint, wave } of choices) {
    const button = document.createElement('button');
    button.dataset.choice = name;
    button.title = hint;
    const text = document.createElement('span');
    text.append(label);
    if (!wave) text.append(document.createElement('br'), Object.assign(document.createElement('small'), { textContent: hint }));
    button.append(text);
    if (wave) button.append(createPicture('0 0 48 24', [{ d: wave }]));
    button.addEventListener('click', () => onChoose(name));
    container.append(button);
  }
}
