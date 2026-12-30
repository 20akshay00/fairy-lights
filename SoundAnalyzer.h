#pragma once

#include "Microphone.h"
#include "MusicSettings.h"

// What the music is doing, updated 50 times a second. Loudness is in millivolts.
struct SoundFrame {
  static constexpr float SECONDS = 0.02;

  float bass = 0;
  float treble = 0;
  bool isBeat = false;
};

// A standard second-order filter.
class Filter {
public:
  enum class Keep { Below, Above };

  void configure(Keep keep, float hz);
  float apply(float input);

private:
  float b0_ = 1, b1_ = 0, b2_ = 0, a1_ = 0, a2_ = 0;
  float z1_ = 0, z2_ = 0;
};

// Splits the sound into bass and treble, smooths both, and spots beats in the bass.
class SoundAnalyzer {
public:
  // Returns true when a new frame is ready.
  bool feed(const SoundSample &sample, const MusicSettings &settings, SoundFrame &frame);
  float micLevel() const { return level_; }  // The mic's resting voltage, in millivolts.

private:
  void configureFilters(const MusicSettings &settings);
  bool isBeat(float loudness, const MusicSettings &settings);

  static constexpr int RECENT_FRAMES = 6;

  Filter lowCut_, highCut1_, highCut2_;
  float lowHz_ = 0, highHz_ = 0;

  float level_ = -1;
  float bassEnergy_ = 0, trebleEnergy_ = 0;
  int samples_ = 0;
  float bass_ = 0, treble_ = 0;

  float recent_[RECENT_FRAMES] = {};
  int framesHeard_ = 0;
  int framesSinceBeat_ = 0;
  float usualRise_ = 0, riseVariance_ = 0;
};
