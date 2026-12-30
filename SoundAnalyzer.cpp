#include "SoundAnalyzer.h"

#include <Arduino.h>

namespace {
constexpr float SAMPLES_PER_SECOND = 1000;
constexpr int SAMPLES_PER_FRAME = SoundFrame::SECONDS * SAMPLES_PER_SECOND;
constexpr int WARM_UP_FRAMES = 50;
constexpr int MIN_FRAMES_BETWEEN_BEATS = 12;  // 240 ms

// Moves a value towards its target; louder sounds are followed faster than quieter ones.
float smooth(float current, float target, float smoothing) {
  const float falling = 1 - 0.93f * smoothing;
  const float rising = min(1.0f, falling * 1.8f);
  return current + (target - current) * (target > current ? rising : falling);
}
}  // namespace

void Filter::configure(Keep keep, float hz) {
  const float w = TWO_PI * hz / SAMPLES_PER_SECOND;
  const float alpha = sinf(w) * M_SQRT1_2;  // Q = 0.707: no peak at the cutoff.
  const float cosine = cosf(w);
  const float a0 = 1 + alpha;
  const bool below = keep == Keep::Below;
  b0_ = (below ? 1 - cosine : 1 + cosine) / 2 / a0;
  b1_ = (below ? 1 - cosine : -1 - cosine) / a0;
  b2_ = b0_;
  a1_ = -2 * cosine / a0;
  a2_ = (1 - alpha) / a0;
}

float Filter::apply(float input) {
  const float output = b0_ * input + z1_;
  z1_ = b1_ * input - a1_ * output + z2_;
  z2_ = b2_ * input - a2_ * output;
  return output;
}

void SoundAnalyzer::configureFilters(const MusicSettings &settings) {
  if (settings.bassLowHz == lowHz_ && settings.bassHighHz == highHz_) return;
  lowHz_ = settings.bassLowHz;
  highHz_ = settings.bassHighHz;
  constexpr float NARROWEST_HZ = 20;
  const float high = max(highHz_, lowHz_ + NARROWEST_HZ);
  lowCut_.configure(Filter::Keep::Above, lowHz_);
  highCut1_.configure(Filter::Keep::Below, high);
  highCut2_.configure(Filter::Keep::Below, high);
}

bool SoundAnalyzer::feed(const SoundSample &sample, const MusicSettings &settings, SoundFrame &frame) {
  configureFilters(settings);
  if (level_ < 0) level_ = sample.average;
  level_ += (sample.average - level_) * 0.005f;

  const float bass = highCut2_.apply(highCut1_.apply(lowCut_.apply(sample.average - level_)));
  bassEnergy_ += bass * bass;
  trebleEnergy_ += sample.spread * sample.spread;
  if (++samples_ < SAMPLES_PER_FRAME) return false;

  const float bassLoudness = sqrtf(bassEnergy_ / samples_);
  const float trebleLoudness = sqrtf(trebleEnergy_ / samples_);
  bassEnergy_ = trebleEnergy_ = samples_ = 0;

  bass_ = smooth(bass_, bassLoudness, settings.smoothing);
  treble_ = smooth(treble_, trebleLoudness, settings.smoothing);
  frame = {bass_, treble_, isBeat(bassLoudness, settings)};
  return true;
}

// A beat is a jump in the bass that stands out from its usual ups and downs.
bool SoundAnalyzer::isBeat(float loudness, const MusicSettings &settings) {
  const float before = (recent_[0] + recent_[1] + recent_[2] + recent_[3]) / 4;
  const float rise = loudness - before;
  memmove(recent_, recent_ + 1, sizeof(recent_) - sizeof(recent_[0]));
  recent_[RECENT_FRAMES - 1] = loudness;
  framesSinceBeat_++;

  const float strictness = 1 - settings.sensitivity;
  const float standsOut = usualRise_ + (0.5f + 3 * strictness) * sqrtf(riseVariance_);
  const float bigEnough = (0.1f + 0.8f * strictness) * before;
  const bool beat = framesHeard_ >= WARM_UP_FRAMES && framesSinceBeat_ > MIN_FRAMES_BETWEEN_BEATS &&
                    loudness > settings.bassGate && rise > max(standsOut, bigEnough);

  constexpr float ADAPTATION = 0.0133;  // Learns the usual ups and downs over about 1.5 s.
  const float surprise = rise - usualRise_;
  usualRise_ += surprise * ADAPTATION;
  riseVariance_ += (surprise * surprise - riseVariance_) * ADAPTATION;
  if (framesHeard_ < WARM_UP_FRAMES) framesHeard_++;
  if (beat) framesSinceBeat_ = 0;
  return beat;
}
