#include "src/BluetoothRemote.h"
#include "src/Commands.h"
#include "src/LedStrip.h"
#include "src/LightShow.h"
#include "src/Microphone.h"
#include "src/SettingsStore.h"
#include "src/SoundAnalyzer.h"

constexpr int ODDS_PIN = 18;
constexpr int EVENS_PIN = 19;
constexpr int MICROPHONE_PIN = 34;
constexpr int LOOP_MS = 5;

bool saveSettings();

LedStrip strip(ODDS_PIN, EVENS_PIN);
Microphone microphone(MICROPHONE_PIN);
SoundAnalyzer analyzer;
LightShow show;
Commands commands(show, saveSettings);
BluetoothRemote remote;
GroupLevels shown;

void setup() {
  strip.begin();
  Serial.begin(115200);
  Serial.setTimeout(20);
  SettingsStore::load(show.settings);
  remote.begin("LED light");
  microphone.begin();  // Last, because starting Bluetooth may write to flash.
  Serial.println("Ready. Send \"help\" for commands.");
}

void loop() {
  handleCommands();
  listen();
  shown = show.advance(secondsSinceLastLoop());
  strip.show(shown);
  delay(LOOP_MS);
}

bool saveSettings() {
  microphone.pause();
  const bool saved = SettingsStore::save(show.settings);
  microphone.resume();
  return saved;
}

void handleCommands() {
  String line;
  while (remote.receive(line)) {
    const String reply = commands.run(line);
    if (!reply.isEmpty()) remote.send(reply);
  }
  if (Serial.available()) Serial.println(commands.run(Serial.readStringUntil('\n')));
}

void listen() {
  SoundSample sample;
  SoundFrame frame;
  while (microphone.read(sample)) {
    if (!analyzer.feed(sample, show.settings.music, frame)) continue;
    show.hear(frame);
    if (commands.wantsLiveReadings()) sendLiveReadings(frame);
  }
}

// Sends "~bass treble odds evens beat mic" about 17 times a second.
void sendLiveReadings(const SoundFrame &frame) {
  constexpr int FRAMES_PER_READING = 3;
  static int frames = 0;
  static bool beatSeen = false;
  beatSeen |= frame.isBeat;
  if (++frames < FRAMES_PER_READING) return;

  char reading[48];
  snprintf(reading, sizeof(reading), "~%.1f %.1f %ld %ld %d %.0f", frame.bass, frame.treble,
           lroundf(shown.odds * 100), lroundf(shown.evens * 100), beatSeen, analyzer.micLevel());
  remote.send(reading);
  frames = 0;
  beatSeen = false;
}

float secondsSinceLastLoop() {
  static unsigned long lastLoop = micros();
  const unsigned long now = micros();
  const float seconds = (now - lastLoop) / 1e6f;
  lastLoop = now;
  return seconds;
}
