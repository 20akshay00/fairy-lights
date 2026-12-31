#include "SoundAnalyzer.h"

#include <Arduino.h>

namespace {
constexpr float HZ_PER_BIN = float(Microphone::READINGS_PER_SECOND) / Spectrum::WINDOW;
constexpr float TREBLE_LOW_HZ = 2000;  // Above most of the voice: cymbals, snares and consonants.
constexpr float HIGHEST_HZ = 7000;
constexpr float LOWEST_HZ = 30;

constexpr int WARM_UP_FRAMES = 100;
constexpr int MIN_FRAMES_BETWEEN_BEATS = 20;   // 200 ms
constexpr int QUIET_FRAMES_BEFORE_STOP = 200;  // Keeps the beat through a 2 second break.

int binAt(float hz) { return constrain(int(lroundf(hz / HZ_PER_BIN)), 1, Spectrum::BINS - 1); }

// Moves a value towards its target; louder sounds are followed faster than quieter ones.
float smooth(float current, float target, float smoothing) {
  const float falling = 1 - sqrtf(0.93f * smoothing);
  const float rising = min(1.0f, falling * 1.8f);
  return current + (target - current) * (target > current ? rising : falling);
}
}  // namespace

bool SoundAnalyzer::feed(float reading, const MusicSettings &settings, SoundFrame &frame) {
  spectrum_.add(reading);
  sum_ += reading;
  if (++readings_ < SoundFrame::READINGS) return false;

  const float average = sum_ / readings_;
  level_ = level_ < 0 ? average : level_ + (average - level_) * 0.05f;
  sum_ = readings_ = 0;

  spectrum_.measure(power_);
  const float bass = loudnessBetween(settings.bassLowHz, settings.bassHighHz);
  const float treble = loudnessBetween(TREBLE_LOW_HZ, HIGHEST_HZ);
  bass_ = smooth(bass_, bass, settings.smoothing);
  treble_ = smooth(treble_, treble, settings.smoothing);

  // Without a treble limit, treble cannot tell music from noise, so only the bass counts.
  const bool isQuiet = bass < settings.bassGate && (settings.trebleGate <= 0 || treble < settings.trebleGate);
  frame = {bass_, treble_, isBeat(measureOnset(), isQuiet, settings.sensitivity)};
  return true;
}

float SoundAnalyzer::loudnessBetween(float lowHz, float highHz) const {
  const int first = binAt(lowHz);
  const int last = max(first, binAt(highHz));
  float sum = 0;
  for (int bin = first; bin <= last; bin++) sum += power_[bin];
  return sqrtf(sum);
}

// How much new sound starts in this frame: the rises of all bands together. Each band is compared
// with its own usual loudness, so quiet bands count as much as loud ones.
float SoundAnalyzer::measureOnset() {
  const bool isWarmingUp = framesHeard_ < WARM_UP_FRAMES;
  if (isWarmingUp) framesHeard_++;
  const float adaptation = isWarmingUp ? 0.03f : 0.004f;  // 2.5 seconds once warm.

  float onset = 0;
  int first = binAt(LOWEST_HZ);
  for (int band = 0; band < BANDS; band++) {
    const float topHz = LOWEST_HZ * powf(HIGHEST_HZ / LOWEST_HZ, float(band + 1) / BANDS);
    const int end = max(first + 1, binAt(topHz));
    float power = 0;
    for (int bin = first; bin < end; bin++) power += power_[bin];
    first = end;

    const float loudness = sqrtf(power);
    usual_[band] += (loudness - usual_[band]) * adaptation;
    constexpr float FAINTEST = 0.05;  // Millivolts; avoids dividing by nothing.
    const float compressed = log1pf(loudness / (usual_[band] + FAINTEST));
    onset += max(0.0f, compressed - beforeLast_[band]) / BANDS;
    beforeLast_[band] = last_[band];
    last_[band] = compressed;
  }
  usualOnset_ += (onset - usualOnset_) * 0.02f;
  return max(0.0f, onset - usualOnset_);
}

// Follows the pulse when there is a clear one. Otherwise, such as in the first seconds of a song,
// every strong onset counts as a beat.
bool SoundAnalyzer::isBeat(float onset, bool isQuiet, float sensitivity) {
  framesOfQuiet_ = isQuiet ? framesOfQuiet_ + 1 : 0;
  const bool isPlaying = framesOfQuiet_ < QUIET_FRAMES_BEFORE_STOP && framesHeard_ >= WARM_UP_FRAMES;
  const bool isOnPulse = tracker_.feed(isPlaying ? onset : 0);
  framesSinceBeat_++;

  const float strictness = 1 - sensitivity;
  const float pulseNeeded = 0.25f * strictness * (hasPulse_ ? 0.5f : 1);  // Once found, keep it.
  hasPulse_ = tracker_.confidence() > pulseNeeded;
  const bool isStrong = !isQuiet && onset > (0.5f + 2.5f * strictness) * usualOnset_;
  const bool beat = isPlaying && framesSinceBeat_ > MIN_FRAMES_BETWEEN_BEATS && (hasPulse_ ? isOnPulse : isStrong);
  if (beat) framesSinceBeat_ = 0;
  return beat;
}
