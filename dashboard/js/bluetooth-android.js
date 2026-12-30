// Bluetooth through the Android app, which provides window.AndroidLight (see LightBridge.java).
//
// Each request is answered by one event: open -> "opened" or "failed", write -> "written"
// or "failed". "text" and "lost" can arrive at any time.

export class AndroidBluetooth {
  onText = () => {};
  onLost = () => {};

  #pending = null;

  static get isSupported() { return 'AndroidLight' in window; }

  constructor() {
    window.onAndroidLight = (type, detail) => this.#handle(type, detail);
  }

  async isAvailable() { return window.AndroidLight.isBluetoothOn(); }

  async choose() { /* The app finds the light by itself while opening. */ }

  open() { return this.#request(() => window.AndroidLight.open()); }

  write(text) { return this.#request(() => window.AndroidLight.write(text)); }

  close() {
    window.AndroidLight.close();
    this.#settle('reject', new Error('Disconnected.'));
  }

  #request(start) {
    return new Promise((resolve, reject) => {
      this.#pending = { resolve, reject };
      start();
    });
  }

  #settle(outcome, value) {
    const pending = this.#pending;
    this.#pending = null;
    pending?.[outcome](value);
  }

  #handle(type, detail) {
    if (type === 'text') this.onText(detail);
    else if (type === 'failed') this.#settle('reject', new Error(detail));
    else if (type === 'lost') {
      this.#settle('reject', new Error('The connection was lost.'));
      this.onLost();
    } else this.#settle('resolve');
  }
}
