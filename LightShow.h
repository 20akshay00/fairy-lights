#pragma once

#include <Arduino.h>

#include "LedStrip.h"
#include "MusicLights.h"
#include "Pattern.h"

enum class Effect { Steady, Fade, Alternate, Strobe, Pattern, Music, Split, Beats };

const char *nameOf(Effect effect);
bool findEffect(const String &name, Effect &found);

// Everything the user can change. Plain data, so it can be saved as it is.
struct ShowSettings {
  static constexpr float MIN_SPEED = 0.1;
  static constexpr float MAX_SPEED = 10;

  bool isOn = false;
  GroupLevels brightness = {1, 1};
  Effect effect = Effect::Steady;
  float speed = 0.5;  // Cycles per second, for fade, alternate and strobe.
  MusicSettings music;
  Pattern pattern;
};

// Decides what the light should be doing. Knows nothing about pins or Bluetooth.
class LightShow {
public:
  ShowSettings settings;

  void hear(const SoundFrame &frame);     // Call for every new frame of sound.
  GroupLevels advance(float seconds);     // Moves time forward and returns the levels to show.

private:
  GroupLevels effectLevels();

  float cycle_ = 0;           // Position within the effect's cycle, from 0 to 1.
  float patternSeconds_ = 0;  // Position within the pattern.
  MusicLights musicLights_;
  GroupLevels musicLevels_;
};
