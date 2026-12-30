import { color, prepare } from './canvas.js';
import { MAX_STEPS, copyOf, durationOf } from './patterns.js';

const LANES = ['odds', 'evens'];
const LANE_HEIGHT = 112;
const LANE_GAP = 12;
const RULER_HEIGHT = 22;
const MIN_STEP_WIDTH = 18;
const LEVEL_SNAP = 5;
const MAX_UNDO = 50;

const laneTop = (lane) => LANES.indexOf(lane) * (LANE_HEIGHT + LANE_GAP);

// A two-lane timeline. Dragging paints brightness; "change" fires after every edit
// and "select" when another step is picked.
export class PatternEditor extends EventTarget {
  steps = [];
  selected = 0;
  playheadMs = null;

  #undo = [];
  #paintingLane = null;

  constructor(canvas) {
    super();
    this.canvas = canvas;
    canvas.addEventListener('pointerdown', (event) => this.#startPainting(event));
    canvas.addEventListener('pointermove', (event) => this.#paint(event));
    for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { this.#paintingLane = null; });
  }

  get step() { return this.steps[this.selected]; }
  get canUndo() { return this.#undo.length > 0; }
  get canAdd() { return this.steps.length < MAX_STEPS; }

  open(steps) {
    this.steps = copyOf(steps);
    this.selected = 0;
    this.#undo = [];
    this.#announce('select');
  }

  select(index) {
    this.selected = (index + this.steps.length) % this.steps.length;
    this.#announce('select');
  }

  // Call once before a change or a drag, so one undo reverses all of it.
  remember() {
    this.#undo.push(copyOf(this.steps));
    if (this.#undo.length > MAX_UNDO) this.#undo.shift();
  }

  undo() {
    if (!this.canUndo) return;
    this.steps = this.#undo.pop();
    this.selected = Math.min(this.selected, this.steps.length - 1);
    this.#announce('select');
    this.#announce('change');
  }

  update(values) {
    Object.assign(this.step, values);
    this.#announce('change');
  }

  addStep() {
    if (!this.canAdd) return;
    this.remember();
    this.steps.splice(this.selected + 1, 0, copyOf(this.step));
    this.select(this.selected + 1);
    this.#announce('change');
  }

  deleteStep() {
    if (this.steps.length === 1) return;
    this.remember();
    this.steps.splice(this.selected, 1);
    this.select(Math.min(this.selected, this.steps.length - 1));
    this.#announce('change');
  }

  draw() {
    const boxes = this.#boxes();
    const width = Math.ceil(boxes.at(-1).right);
    this.canvas.style.width = `${width}px`;
    const { context } = prepare(this.canvas, width, 2 * LANE_HEIGHT + LANE_GAP + RULER_HEIGHT);
    LANES.forEach((lane) => this.#drawLane(context, lane, boxes, width));
    this.#drawSelection(context, boxes[this.selected]);
    this.#drawRuler(context, boxes);
    if (this.playheadMs !== null) this.#drawPlayhead(context, boxes);
  }

  // Where each step sits: as wide as it is long, but never too thin to touch.
  #boxes() {
    const available = this.canvas.parentElement.clientWidth;
    const total = durationOf(this.steps);
    let left = 0;
    return this.steps.map(({ ms }) => {
      const box = { left, right: left + Math.max(MIN_STEP_WIDTH, (ms / total) * available) };
      left = box.right;
      return box;
    });
  }

  #drawLane(context, lane, boxes, width) {
    const top = laneTop(lane);
    const y = (level) => top + LANE_HEIGHT * (1 - level / 100);
    context.fillStyle = color('raised');
    context.fillRect(0, top, width, LANE_HEIGHT);
    context.fillStyle = color(lane);
    this.steps.forEach((step, index) => {
      const next = this.steps[(index + 1) % this.steps.length];
      const { left, right } = boxes[index];
      context.beginPath();
      context.moveTo(left + 1, top + LANE_HEIGHT);
      context.lineTo(left + 1, y(step[lane]));
      context.lineTo(right - 1, y(step.glide ? next[lane] : step[lane]));
      context.lineTo(right - 1, top + LANE_HEIGHT);
      context.fill();
    });
  }

  #drawSelection(context, { left, right }) {
    context.strokeStyle = color('text');
    context.lineWidth = 2;
    context.strokeRect(left + 1, 1, right - left - 2, 2 * LANE_HEIGHT + LANE_GAP - 2);
  }

  #drawRuler(context, boxes) {
    context.font = '12px system-ui';
    context.fillStyle = color('muted');
    context.textAlign = 'center';
    this.steps.forEach(({ ms }, index) => {
      const { left, right } = boxes[index];
      const label = ms >= 1000 ? `${+(ms / 1000).toFixed(2)} s` : `${ms}`;
      if (context.measureText(label).width < right - left - 4) context.fillText(label, (left + right) / 2, 2 * LANE_HEIGHT + LANE_GAP + 16);
    });
  }

  #drawPlayhead(context, boxes) {
    let left = this.playheadMs % durationOf(this.steps);
    const index = this.steps.findIndex(({ ms }) => (left < ms ? true : ((left -= ms), false)));
    const box = boxes[index];
    const x = box.left + (left / this.steps[index].ms) * (box.right - box.left);
    context.fillStyle = color('text');
    context.fillRect(x - 1, 0, 2, 2 * LANE_HEIGHT + LANE_GAP);
  }

  #startPainting(event) {
    this.canvas.setPointerCapture(event.pointerId);
    this.#paintingLane = event.offsetY < LANE_HEIGHT + LANE_GAP / 2 ? 'odds' : 'evens';
    this.remember();
    this.#paint(event);
  }

  #paint({ offsetX, offsetY }) {
    const lane = this.#paintingLane;
    if (!lane) return;
    const found = this.#boxes().findIndex(({ right }) => offsetX < right);
    const index = found < 0 ? this.steps.length - 1 : found;
    const level = 100 * (1 - (offsetY - laneTop(lane)) / LANE_HEIGHT);
    this.steps[index][lane] = Math.min(100, Math.max(0, Math.round(level / LEVEL_SNAP) * LEVEL_SNAP));
    this.selected = index;
    this.#announce('select');
    this.#announce('change');
  }

  #announce(type) { this.dispatchEvent(new Event(type)); }
}
