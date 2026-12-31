# Fairy lights

Controls a two-group LED strip ("odds" and "evens") over Bluetooth, using an ESP32,
an H-bridge and a KY-038 microphone. It plays effects and custom patterns, and
reacts to music.

| Part | ESP32 pin |
| ---- | --------- |
| Odds output to the H-bridge | GPIO 18 |
| Evens output to the H-bridge | GPIO 19 |
| KY-038 `A0` | GPIO 34 |
| KY-038 `+` | 3V3 (not 5V) |
| KY-038 `G` | GND |

## Circuit

![Circuit diagram: an H-bridge drives the LED string, and a KY-038 microphone connects to the ESP32](docs/circuit.svg)

The LED string holds two groups wired in opposite directions, so the direction of the
current decides which group lights. Points with the same letter (A or B) are connected.
GPIO 18 turns on Q1, which also turns on Q4 and lights the odds. GPIO 19 does the same
with Q2 and Q3 for the evens.

> **Never set GPIO 18 and 19 high at the same time.** That turns on all four
> transistors and shorts the 5 V supply. `LedStrip` prevents it; keep that in mind if you
> change the code.

## Dashboard

Open <https://20akshay00.github.io/fairy-lights/>, press **Connect** and choose
**LED light**. It needs Chrome or Edge with Bluetooth, on Android or a computer; iPhone
browsers do not support it. To run it from this folder instead, use
`.\open-dashboard.ps1`.

After the first visit it also opens without internet. To keep it as an app, press
**Install as an app** at the bottom, or use **Add to Home screen** in Chrome's menu.
When adding or renaming a dashboard file, update the list in
`dashboard/service-worker.js`, or it will be missing offline.

- **Lights:** brightness, and the steady, fade, alternate and strobe effects.
- **Music:** three styles, a live view of what the mic hears, and tuning sliders.
- **Patterns:** draw your own, play, save, export and import them. They are saved in
  the browser, so export them to move to another device.
- Changing tabs leaves the lights as they are; choosing an effect or pattern plays it.
- **Keep these settings after power-off** stores the current setup on the ESP32.

Only one device can connect at a time. The page talks to the light directly over
Bluetooth and sends nothing to the internet.

## Android app

The app is the same dashboard with its own Bluetooth, so it works without Chrome. It
needs Android 8 or newer and has no internet access. Download
[fairy-lights.apk](https://20akshay00.github.io/fairy-lights/fairy-lights.apk),
open it, and allow your browser to install apps when Android asks.

Patterns saved on the website do not appear in the app by themselves. Export them from
one and import them into the other.

To build it (needs JDK 17 and the Android SDK, which Android Studio includes):

```powershell
cd android
.\gradlew assembleRelease
copy app\build\outputs\apk\release\app-release.apk fairy-lights.apk
```

Pushing `android/fairy-lights.apk` puts it on the website. For each new release, first
raise `versionCode` and `versionName` in `android/app/build.gradle`. The app contains a
copy of the dashboard, so dashboard changes reach it only through a new release.

Release builds are signed with `fairy-lights.jks` and `fairy-lights.properties` in
`.android` in your user folder. **Back up both files and never commit them:** without
them, a new version cannot update an app that is already installed.

## Text commands

These work from a Bluetooth LE terminal app (Serial Bluetooth Terminal on Android) and
over USB serial at 115200 baud.

| Command | Effect |
| ------- | ------ |
| `on`, `off` | Switch the light |
| `odds 80`, `evens 40`, `both 60` | Brightness, 0-100 |
| `effect fade` | `steady`, `fade`, `alternate`, `strobe`, `pattern`, `music` (follow loudness), `split` (bass on evens, treble on odds) or `beats` (odds and evens take turns) |
| `speed 2` | Cycles per second for the simple effects, 0.1-10 |
| `fade 600` | How long music lights take to fade, in ms |
| `glow 10` | Minimum brightness while music plays, 0-100 |
| `smoothing 40`, `sensitivity 60` | 0-100 |
| `bassgate 1`, `treblegate 0` | Ignore sound quieter than this, in mV |
| `basslow 30`, `basshigh 160` | The range that counts as bass, in Hz |
| `save` | Keep the current settings after a power cut |
| `status`, `settings`, `help` | Show the state, every setting, or the commands |

There is no pairing or password: anyone in Bluetooth range can connect.

### Message format

For writing another app. The board is named `LED light` and uses the Nordic UART service
(`dashboard/js/bluetooth-ids.js` has the IDs). Write one command at a time, up to 63 characters
and without a line break. Replies are text split into pieces of up to 20 bytes; a line ends
at `\n`.

| Send | Reply |
| ---- | ----- |
| Most commands | The new state, such as `on, fade, odds 100, evens 100, speed 0.5` |
| Anything invalid | A line starting with `Try:` |
| `save` | `Saved` or `Could not save` |
| `settings` | One `=name value` line per setting, then `=end` |
| `live on`, `live off` | Starts or stops about 17 readings a second (Bluetooth only): `~bass treble odds evens beat mic` |
| `pattern new` | Nothing. Starts a new pattern. |
| `step 500 100 0 glide` | Nothing. Adds a step: length (20-10000 ms), odds and evens (0-100), then `hold` or `glide` to the next step. Up to 48. |
| `pattern done 4` | The new state. The number must match the steps received, or the old pattern stays. Then send `effect pattern` to play it. |

In a reading, bass and treble are in mV, odds and evens are the light levels (0-100),
beat is 1 or 0, and mic is the resting level in mV.

## Microphone

The dashboard's Music tab shows the mic's resting level. Turn the KY-038's screw until
it reads 1 to 2 V. At 0 V, check the wiring first. Place the mic against the speaker.

Then pause the music and press **Tune to this room**. It listens for 6 seconds and sets
**Ignore bass below** and **Ignore treble below** just above the noise. Repeat it after
moving the mic or changing the wiring, and press **Keep these settings after power-off**.

## Code

| Folder | Contents |
| ------ | -------- |
| `firmware/` | The ESP32 program |
| `dashboard/` | The web page; `js/light.js` talks to the light, `js/bluetooth-*.js` do the Bluetooth, `js/pattern-page.js` is the Patterns tab, `js/app.js` ties it together |
| `dashboard/font/` | Familjen Grotesk and its licence (SIL Open Font License) |
| `android/` | The Android app, which shows `dashboard/` and provides its Bluetooth |
| `tests/` | Checks for the dashboard and the board |
| `docs/` | The circuit diagram |

`firmware/firmware.ino` holds the pins, start-up and main loop. The rest is in
`firmware/src/`:

| File | Job |
| ---- | --- |
| `LedStrip` | Turns two brightness levels into H-bridge timing |
| `LightShow` | All settings, and the effect currently playing |
| `Pattern` | A custom sequence of steps |
| `Microphone` | Reads the KY-038 in the background |
| `Spectrum` | Splits sound into frequencies |
| `SoundAnalyzer` | Measures bass and treble, and notices when new sounds start |
| `BeatTracker` | Finds the tempo and predicts the beats |
| `MusicLights` | Turns sound into light |
| `Commands` | Understands the text commands |
| `BluetoothRemote` | Passes text to and from the phone or dashboard |
| `SettingsStore` | Keeps settings in flash |

Beats are not taken from the bass alone. `SoundAnalyzer` adds up the sudden rises in 20
frequency bands, and `BeatTracker` finds the tempo at which they repeat, from 60 to 200
beats a minute, and flashes in time with it. While it finds no clear tempo, every strong new
sound counts as a beat. When one song cuts straight into another, the flashes can be off for
about 5 seconds. Slow songs may flash twice per beat.

`LedStrip` alternates the groups 1,000 times a second in hardware, with both outputs
off for 50 µs at each switch. When both groups are lit they share the time, so each is
dimmer than it would be alone.

## Setup

- **Board:** ESP32-D0WD-V3, 4 MB flash, CH340 USB-serial (`COM6` when last flashed)
- **Toolchain:** Arduino CLI 1.3.1 with the `esp32:esp32` core 3.3.2
- **Board name (FQBN):** `esp32:esp32:esp32` (generic "ESP32 Dev Module")

The code uses the Arduino API (`setup`/`loop`, `digitalWrite`), so it does not
build as a plain ESP-IDF project.

## Build and flash

`.\flash.ps1` finds the board, compiles and uploads. It keeps the settings saved on the
board. To do it by hand, in PowerShell from the repository folder:

```powershell
$cli = 'C:\Program Files\Arduino CLI\arduino-cli.exe'

# Find the port (look for "USB-SERIAL CH340")
Get-CimInstance Win32_PnPEntity | Where-Object Name -match 'CH340' | Select-Object Name

# Compile, upload and verify
& $cli compile --upload --verify --fqbn esp32:esp32:esp32 --port COM6 firmware
```

To compile only, drop `--upload --verify --port COM6`.

In the Arduino IDE: open `firmware/firmware.ino`, select **ESP32 Dev Module** and the
port, then click Upload.

On a new machine, install the core first:

```powershell
& $cli config init
& $cli config add board_manager.additional_urls https://espressif.github.io/arduino-esp32/package_esp32_index.json
& $cli core update-index
& $cli core install esp32:esp32@3.3.2
```

## Tests

Run the dashboard tests after changing `dashboard/`. They use Chrome with a pretend light,
and need Node.js 20 or newer:

```powershell
cd tests\dashboard
npm install
npm test
```

Run the board test after changing `firmware/` and flashing it. It uses the real light over
USB and Bluetooth, so disconnect your phone first:

```powershell
cd tests\board
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python board_test.py COM6
```

It leaves the saved settings alone unless you add `--save`.

## VS Code

`.vscode/c_cpp_properties.json` points the C/C++ extension at the ESP32 core
headers. Its paths include version numbers, so update them if you upgrade the core.
Do not add a `main.c` to `firmware/`: it is compiled as plain C, which gives "implicit
declaration" errors and breaks the build.

## Troubleshooting

- **The light does not show up over Bluetooth:** it is hidden while something is connected.
  Close the dashboard and the app on every device, or turn the phone's Bluetooth off and
  on. If it stays hidden, press the board's EN button; this loses settings you have not kept.
- **Port busy or access denied:** close any serial monitor using the port.
- **Stuck on `Connecting....`:** hold the board's BOOT button until writing starts.
- **No CH340 port listed:** try another USB cable (some are charge-only), then
  check the CH340 driver.
- **Sketch not found:** the main file must be named after its folder
  (`firmware/firmware.ino`). Rename both together.
- **Nothing on the serial monitor:** set it to 115200 baud and reset the board. It
  should print `Ready.`

## License

[MIT](LICENSE), except the Familjen Grotesk font, which has its own
[SIL Open Font License](dashboard/font/OFL.txt).
