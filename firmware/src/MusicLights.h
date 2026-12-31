#pragma once

#include "LedStrip.h"
#include "SoundAnalyzer.h"

// Turns a loudness into a light level from 0 to 1, adapting to the music's volume.
class LoudnessFollower {
public:
  float follow(float loudness, float gate, float fadeMs);

private:
  float quiet_ = -1;
  float loud_ = 0;
  float light_ = 0;
};

// Turns sound into light, in three styles.
class MusicLights {
public:
  enum class Style {
    Together,  // Both groups follow the loudness, mostly of the bass.
    Split,     // Odds follow the treble, evens the bass.
    Beats,     // Beats flash the groups in turn.
  };

  GroupLevels respond(const SoundFrame &frame, Style style, const MusicSettings &settings);

private:
  GroupLevels flashOnBeats(bool isBeat, float fadeMs);

  LoudnessFollower bass_, treble_;
  float flash_ = 0;
  bool oddsTurn_ = false;
  float secondsOfQuiet_ = 0;
};
