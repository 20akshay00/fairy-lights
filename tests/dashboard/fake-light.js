// Runs inside the page before it loads, and replaces Web Bluetooth with a pretend light.
// Tests use window.fakeLight: `received` lists the commands sent, `micLevel` sets the
// microphone's resting level in mV, `quietRoom` ([bass, treble] in mV) replaces the music
// with noise and a rare spike, and `drop()` breaks the connection.
export function installFakeLight() {
  const settings = {
    power: 'off', effect: 'music', odds: '100.0', evens: '100.0', speed: '0.5', basslow: '30.0', basshigh: '340.0',
    bassgate: '1.0', treblegate: '0.0', smoothing: '40.0', fade: '250.0', glow: '10.0', sensitivity: '60.0',
  };
  const PACKET_BYTES = 20;
  const WRITE_MS = 15;
  const READING_MS = 60;
  let sendsReadings = false;
  let receivedSteps = 0;
  let sentReadings = 0;

  const fromLight = { startNotifications: async () => {}, oncharacteristicvaluechanged: null };
  const reply = (text) => {
    const bytes = new TextEncoder().encode(`${text}\n`);
    for (let start = 0; start < bytes.length; start += PACKET_BYTES) {
      fromLight.oncharacteristicvaluechanged({ target: { value: new DataView(bytes.slice(start, start + PACKET_BYTES).buffer) } });
    }
  };

  function run(line) {
    const [name, value, count] = line.split(' ');
    if (line === 'settings') reply([...Object.entries(settings).map((pair) => `=${pair.join(' ')}`), '=end'].join('\n'));
    else if (line === 'save') reply('Saved');
    else if (line === 'on' || line === 'off') settings.power = line;
    else if (name === 'live') sendsReadings = value === 'on';
    else if (line === 'pattern new') receivedSteps = 0;
    else if (name === 'step') receivedSteps++;
    else if (name === 'pattern') reply(+count === receivedSteps ? 'on, pattern' : 'Try: on | off');
    else if (name in settings) settings[name] = value;
    else reply('Try: on | off');
  }

  const toLight = {
    async writeValueWithResponse(bytes) {
      await new Promise((resolve) => setTimeout(resolve, WRITE_MS));
      const line = new TextDecoder().decode(bytes);
      window.fakeLight.received.push(line);
      run(line);
    },
  };
  const service = { getCharacteristic: async (id) => (id.startsWith('6e400002') ? toLight : fromLight) };
  const device = new EventTarget();
  device.gatt = {
    connect: async () => ({ getPrimaryService: async () => service }),
    disconnect: () => window.fakeLight.drop(),
  };

  window.fakeLight = {
    received: [],
    micLevel: 1400,
    quietRoom: null,
    drop() {
      sendsReadings = false;
      device.dispatchEvent(new Event('gattserverdisconnected'));
    },
  };
  setInterval(() => {
    if (!sendsReadings) return;
    if (window.fakeLight.quietRoom) {
      const [bass, treble] = window.fakeLight.quietRoom;
      const isSpike = ++sentReadings % 40 === 0;
      return reply(`~${isSpike ? 25 : bass} ${isSpike ? 25 : treble} 0 0 0 ${window.fakeLight.micLevel}`);
    }
    const sinceBeat = (performance.now() / 1000) % 0.5;
    const punch = Math.exp(-8 * sinceBeat);
    reply(`~${(1 + 5 * punch).toFixed(1)} 3.5 ${Math.round(20 + 80 * punch)} 40 ${sinceBeat < READING_MS / 1000 ? 1 : 0} ${window.fakeLight.micLevel}`);
  }, READING_MS);
  Object.defineProperty(navigator, 'bluetooth', { value: { requestDevice: async () => device }, configurable: true });
}
