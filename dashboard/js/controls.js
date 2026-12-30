// Builds the page's sliders and choice buttons from descriptions of them.

// setting: {name, label, min, max, step, unit, hint}. onInput gets (name, value) as it moves.
export function createSlider(setting, onInput) {
  const label = document.createElement('label');
  label.className = 'slider';
  label.dataset.name = setting.name;
  const input = Object.assign(document.createElement('input'), { type: 'range', min: setting.min, max: setting.max, step: setting.step ?? 1 });
  const output = document.createElement('output');
  const show = () => { output.textContent = `${+input.value}${setting.unit ?? ''}`; };

  label.append(setting.label, output, input);
  if (setting.hint) label.append(Object.assign(document.createElement('small'), { textContent: setting.hint }));
  input.addEventListener('input', () => {
    show();
    onInput(setting.name, +input.value);
  });

  return {
    element: label,
    input,
    get value() { return +input.value; },
    set value(value) {
      input.value = value;
      show();
    },
  };
}

// Returns {name: slider} for a list of settings, added to the container.
export function createSliders(container, settings, onInput) {
  return Object.fromEntries(settings.map((setting) => {
    const slider = createSlider(setting, onInput);
    container.append(slider.element);
    return [setting.name, slider];
  }));
}

// choice: {name, label, hint}
export function createChoices(container, choices, onChoose) {
  for (const { name, label, hint } of choices) {
    const button = document.createElement('button');
    button.dataset.choice = name;
    button.append(label, Object.assign(document.createElement('small'), { textContent: hint }));
    button.addEventListener('click', () => onChoose(name));
    container.append(button);
  }
}
