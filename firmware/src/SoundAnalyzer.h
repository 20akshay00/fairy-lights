#pragma once

#include "BeatTracker.h"
#include "Microphone.h"
#include "MusicSettings.h"
#include "Spectrum.h"

// What the music is doing, updated about 100 times a second. Loudness is in millivolts.
struct SoundFrame {
  static constexpr int READINGS = 164;
  static constexpr float SECONDS = float(READINGS) / Microphone::READINGS_PER_SECOND;

  float bass = 0;
  float treble = 0;
  bool isBeat = false;
};

// Measures bass and treble, and finds the beats.
//
// Beats are looked for in the whole spectrum, not only the bass: a snare or a guitar carries the
// rhythm just as well, and a steady bass line does not hide them.
class SoundAnalyzer {
public:
  // Takes one microphone reading, in millivolts. Returns true when a new frame is ready.
  bool feed(float reading, const MusicSettings &settings, SoundFrame &frame);
  float micLevel() const { return level_; }  // The mic's resting voltage, in millivolts.

private:
  static constexpr int BANDS = 20;

  float loudnessBetween(float lowHz, float highHz) const;
  float measureOnset();
  bool isBeat(float onset, bool isQuiet, float sensitivity);

  Spectrum spectrum_;
  float power_[Spectrum::BINS];
  int readings_ = 0;
  float sum_ = 0;
  float level_ = -1;
  float bass_ = 0, treble_ = 0;

  // Per band: its usual loudness, and its compressed loudness one and two frames ago.
  float usual_[BANDS] = {}, last_[BANDS] = {}, beforeLast_[BANDS] = {};
  float usualOnset_ = 0;
  int framesHeard_ = 0;

  BeatTracker tracker_;
  bool hasPulse_ = false;
  int framesOfQuiet_ = 0;
  int framesSinceBeat_ = 0;
};
