import { color, prepare } from './canvas.js';

const SECONDS = 10;
const SCALES = [2, 5, 10, 20, 50, 100, 200, 500, 1000, 4000];

// A scrolling chart of one loudness, with the "ignore below" level and beat marks.
export class LiveChart {
  #points = [];

  constructor(canvas) { this.canvas = canvas; }

  add(value, isBeat = false) {
    const now = performance.now() / 1000;
    this.#points.push({ time: now, value, isBeat });
    while (this.#points[0].time < now - SECONDS) this.#points.shift();
  }

  clear() { this.#points = []; }

  draw(gate) {
    const { context, width, height } = prepare(this.canvas);
    const now = performance.now() / 1000;
    const peak = Math.max(gate, ...this.#points.map(({ value }) => value));
    const top = SCALES.find((scale) => scale >= peak) ?? peak;
    const plotTop = 14;
    const plotBottom = height - 4;
    const x = (time) => width - ((now - time) / SECONDS) * width;
    const y = (value) => plotBottom - (value / top) * (plotBottom - plotTop);

    context.font = '12px system-ui';
    context.lineWidth = 1;
    context.strokeStyle = color('line');
    for (const value of [0, top]) line(context, 0, y(value), width, y(value));
    context.fillStyle = color('muted');
    context.fillText(`${top} mV`, 2, y(top) + 14);

    if (gate > 0) {
      context.strokeStyle = color('muted');
      context.setLineDash([4, 4]);
      line(context, 0, y(gate), width, y(gate));
      context.setLineDash([]);
    }

    context.strokeStyle = color('odds');
    context.lineWidth = 2;
    context.lineJoin = 'round';
    context.beginPath();
    this.#points.forEach(({ time, value }) => context.lineTo(x(time), y(value)));
    context.stroke();

    context.fillStyle = color('text');
    for (const { time } of this.#points.filter(({ isBeat }) => isBeat)) {
      context.beginPath();
      context.moveTo(x(time) - 5, 1);
      context.lineTo(x(time) + 5, 1);
      context.lineTo(x(time), 10);
      context.fill();
    }
  }
}

function line(context, x1, y1, x2, y2) {
  context.beginPath();
  context.moveTo(x1, y1);
  context.lineTo(x2, y2);
  context.stroke();
}
