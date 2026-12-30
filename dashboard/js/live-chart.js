import { FONT, color, prepare } from './canvas.js';

const SECONDS = 10;
const SCALES = [2, 5, 10, 20, 50, 100, 200, 500, 1000, 4000];
const SERIES = [{ name: 'bass', color: 'evens' }, { name: 'treble', color: 'odds' }];
const FILL_OPACITY = 0.35; // Both stay visible where they overlap.

// A scrolling chart of bass and treble, with their "ignore below" levels and beat marks.
export class LiveChart {
  #points = [];

  constructor(canvas) { this.canvas = canvas; }

  // reading: {bass, treble, isBeat}
  add(reading) {
    const now = performance.now() / 1000;
    this.#points.push({ ...reading, time: now });
    while (this.#points[0].time < now - SECONDS) this.#points.shift();
  }

  clear() { this.#points = []; }

  // gates: {bass, treble}, the levels below which each is ignored.
  draw(gates) {
    const { context, width, height } = prepare(this.canvas);
    const now = performance.now() / 1000;
    const peak = Math.max(gates.bass, gates.treble, ...this.#points.flatMap(({ bass, treble }) => [bass, treble]));
    const top = SCALES.find((scale) => scale >= peak) ?? peak;
    const plotTop = 14;
    const plotBottom = height - 1;
    const x = (time) => width - ((now - time) / SECONDS) * width;
    const y = (value) => plotBottom - (value / top) * (plotBottom - plotTop);

    context.lineWidth = 1;
    context.strokeStyle = color('line');
    for (const value of [0, top]) line(context, 0, y(value), width, y(value));

    for (const series of SERIES) {
      context.fillStyle = context.strokeStyle = color(series.color);
      this.#drawArea(context, x, (point) => y(point[series.name]), plotBottom);
      if (gates[series.name] > 0) {
        context.lineWidth = 1;
        context.setLineDash([4, 4]);
        line(context, 0, y(gates[series.name]), width, y(gates[series.name]));
        context.setLineDash([]);
      }
    }

    context.font = FONT;
    context.fillStyle = color('muted');
    context.fillText(`${top} mV`, 0, y(top) + 16);
    this.#drawBeats(context, x);
  }

  #drawArea(context, x, y, bottom) {
    if (this.#points.length < 2) return;
    const trace = () => this.#points.forEach((point) => context.lineTo(x(point.time), y(point)));
    context.globalAlpha = FILL_OPACITY;
    context.beginPath();
    context.moveTo(x(this.#points[0].time), bottom);
    trace();
    context.lineTo(x(this.#points.at(-1).time), bottom);
    context.fill();
    context.globalAlpha = 1;
    context.lineWidth = 2.5;
    context.lineJoin = 'round';
    context.beginPath();
    trace();
    context.stroke();
  }

  #drawBeats(context, x) {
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
