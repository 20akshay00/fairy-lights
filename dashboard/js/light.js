// Talks to the ESP32 over Bluetooth Low Energy. Knows the message format, not the page.
//
// Events: "connection" (detail: state), "settings" (detail: {name: value}),
//         "live" (detail: reading), "problem" (detail: text)

const SERVICE = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const TO_LIGHT = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
const FROM_LIGHT = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';
const RECONNECT_DELAYS_MS = [500, 1000, 2000, 4000, 8000];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class Light extends EventTarget {
  state = 'disconnected'; // or 'connecting', 'connected', 'reconnecting'

  #device = null;
  #commands = null;
  #waiting = new Map(); // Topic -> command lines; only the latest per topic matters.
  #isSending = false;
  #partialLine = '';
  #settings = {};
  #decoder = new TextDecoder();
  #encoder = new TextEncoder();

  static get isSupported() { return 'bluetooth' in navigator; }

  async connect() {
    const device = await navigator.bluetooth.requestDevice({ filters: [{ services: [SERVICE] }] });
    if (device !== this.#device) {
      device.addEventListener('gattserverdisconnected', () => this.#recover());
      this.#device = device;
    }
    this.#setState('connecting');
    try {
      await this.#open();
    } catch (error) {
      device.gatt.disconnect();
      this.#setState('disconnected');
      throw error;
    }
  }

  disconnect() {
    this.#setState('disconnected');
    this.#device?.gatt.disconnect();
  }

  // Queues command lines. Newer lines on the same topic replace ones not yet sent,
  // so dragging a slider never builds up a backlog.
  send(topic, ...lines) {
    if (this.state !== 'connected') return;
    this.#waiting.set(topic, lines);
    this.#sendWaiting();
  }

  async #open() {
    const server = await this.#device.gatt.connect();
    const service = await server.getPrimaryService(SERVICE);
    const replies = await service.getCharacteristic(FROM_LIGHT);
    this.#commands = await service.getCharacteristic(TO_LIGHT);
    this.#partialLine = '';
    replies.oncharacteristicvaluechanged = (event) => this.#receive(event.target.value);
    await replies.startNotifications();
    this.#setState('connected');
    this.send('settings', 'settings');
    this.send('live', 'live on');
  }

  async #recover() {
    this.#waiting.clear();
    if (this.state !== 'connected') return; // Closed on purpose, or already being handled.
    this.#setState('reconnecting');
    for (const delay of RECONNECT_DELAYS_MS) {
      await wait(delay);
      if (this.state !== 'reconnecting') return;
      try {
        await this.#open();
        return;
      } catch { /* Out of range or still restarting; try again. */ }
    }
    if (this.state === 'reconnecting') this.#setState('disconnected');
  }

  async #sendWaiting() {
    if (this.#isSending) return;
    this.#isSending = true;
    try {
      while (this.#waiting.size > 0) {
        const [topic, lines] = this.#waiting.entries().next().value;
        this.#waiting.delete(topic);
        for (const line of lines) await this.#commands.writeValueWithResponse(this.#encoder.encode(line));
      }
    } catch (error) {
      this.#waiting.clear();
      if (this.state === 'connected') this.#announce('problem', `Could not send: ${error.message}`);
    } finally {
      this.#isSending = false;
    }
  }

  // Replies arrive in small pieces; a line is complete at its line break.
  #receive(data) {
    const lines = (this.#partialLine + this.#decoder.decode(data)).split('\n');
    this.#partialLine = lines.pop();
    lines.forEach((line) => this.#understand(line.trim()));
  }

  #understand(line) {
    if (line.startsWith('~')) {
      const [bass, treble, odds, evens, beat, micLevel] = line.slice(1).split(' ').map(Number);
      if (Number.isFinite(micLevel)) this.#announce('live', { bass, treble, odds, evens, isBeat: beat === 1, micLevel });
    } else if (line === '=end') {
      this.#announce('settings', this.#settings);
      this.#settings = {};
    } else if (line.startsWith('=')) {
      const [name, value] = line.slice(1).split(' ');
      this.#settings[name] = value;
    } else if (line.startsWith('Try:')) {
      this.#announce('problem', 'The light did not accept that change.');
    } else if (line === 'Saved' || line === 'Could not save') {
      this.#announce('saved', line === 'Saved');
    }
  }

  #setState(state) {
    this.state = state;
    this.#announce('connection', state);
  }

  #announce(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
}
