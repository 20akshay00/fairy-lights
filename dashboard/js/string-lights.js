// Draws the string of lights at the top of the page and sets how brightly each group glows.

const SVG = 'http://www.w3.org/2000/svg';
const BULBS = 16;
const WIRE = 'M-10 34 Q200 150 400 52 T810 34';

function create(name, attributes, parent) {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  parent.append(element);
  return element;
}

export class StringLights {
  #groups = {};

  constructor(svg) {
    const definitions = create('defs', {}, svg);
    const wire = create('path', { d: WIRE, class: 'wire' }, svg);
    for (const name of ['odds', 'evens']) {
      const gradient = create('radialGradient', { id: `glow-${name}` }, definitions);
      create('stop', { offset: '0', class: `glow-${name}`, 'stop-opacity': 0.75 }, gradient);
      create('stop', { offset: '1', class: `glow-${name}`, 'stop-opacity': 0 }, gradient);
    }

    const unlit = create('g', {}, svg);
    for (const name of ['odds', 'evens']) this.#groups[name] = create('g', { class: `lit ${name}` }, svg);

    const length = wire.getTotalLength();
    for (let i = 0; i < BULBS; i++) {
      const { x, y } = wire.getPointAtLength(((i + 0.5) / BULBS) * length);
      const group = i % 2 === 0 ? 'odds' : 'evens';
      const bulb = { cx: x, cy: y + 24, rx: 9, ry: 13 };
      create('ellipse', { ...bulb, class: 'unlit' }, unlit);
      create('rect', { x: x - 5, y: y - 1, width: 10, height: 13, rx: 2, class: 'cap' }, unlit);
      create('circle', { cx: x, cy: y + 24, r: 44, fill: `url(#glow-${group})` }, this.#groups[group]);
      create('ellipse', { ...bulb, class: 'bulb' }, this.#groups[group]);
      create('ellipse', { cx: x, cy: y + 26, rx: 4, ry: 7, class: 'core' }, this.#groups[group]);
    }
  }

  // Levels from 0 to 100.
  show({ odds, evens }) {
    this.#groups.odds.style.opacity = odds / 100;
    this.#groups.evens.style.opacity = evens / 100;
  }
}
