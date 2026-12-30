// Bluetooth through the browser (Web Bluetooth: Chrome and Edge).
import { FROM_LIGHT, SERVICE, TO_LIGHT } from './bluetooth-ids.js';

export class WebBluetooth {
  onText = () => {};
  onLost = () => {};

  #device = null;
  #commands = null;
  #encoder = new TextEncoder();
  #decoder = new TextDecoder();

  static get isSupported() { return 'bluetooth' in navigator; }

  async isAvailable() { return (await navigator.bluetooth.getAvailability?.()) !== false; }

  // Asks the user to pick a light.
  async choose() {
    const device = await navigator.bluetooth.requestDevice({ filters: [{ services: [SERVICE] }] });
    if (device === this.#device) return;
    device.addEventListener('gattserverdisconnected', () => this.onLost());
    this.#device = device;
  }

  async open() {
    const server = await this.#device.gatt.connect();
    const service = await server.getPrimaryService(SERVICE);
    const replies = await service.getCharacteristic(FROM_LIGHT);
    this.#commands = await service.getCharacteristic(TO_LIGHT);
    replies.oncharacteristicvaluechanged = (event) => this.onText(this.#decoder.decode(event.target.value));
    await replies.startNotifications();
  }

  write(text) { return this.#commands.writeValueWithResponse(this.#encoder.encode(text)); }

  close() { this.#device?.gatt.disconnect(); }
}
