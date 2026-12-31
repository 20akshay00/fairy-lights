#include "BeatTracker.h"

#include <Arduino.h>

namespace {
constexpr int FRAMES_BETWEEN_TEMPOS = 25;  // Four times a second.
constexpr float MEMORY = 0.95;     // How much the pulse so far counts, against new onsets.
constexpr float TIGHTNESS = 8;     // How strictly beats keep to the period.
constexpr int USUAL_PERIOD = 50;   // Frames; 120 beats a minute. Settles doubtful cases.
constexpr float OCTAVE_WIDTH = 0.5;  // How far from the usual period is still likely.
constexpr float DRIFT = 2;         // Frames the period may move between two tempo checks.
constexpr float JUMP = 0.02;       // How likely a completely new tempo is.
constexpr int LEAD = 2;            // Frames. Makes up for the time it takes to notice an onset.

float bell(float distance, float width) { return expf(-0.5f * (distance / width) * (distance / width)); }
}  // namespace

bool BeatTracker::feed(float onset) {
  now_ = (now_ + 1) % HISTORY;
  onsets_[now_] = onset;
  score();

  if (--framesToTempo_ <= 0) {
    findTempo();
    framesToTempo_ = FRAMES_BETWEEN_TEMPOS;
  }
  if (--framesToPrediction_ <= 0) predictBeat();
  return framesToBeat_ > 0 && --framesToBeat_ == 0;
}

void BeatTracker::score() {
  scores_[now_] = (1 - MEMORY) * onsets_[now_] + MEMORY * continuedScore(0);
}

// After a change of tempo, the old scores would keep the beats in the wrong place for a while.
void BeatTracker::scoreHistoryAgain() {
  for (float &score : scores_) score = 0;
  for (int i = 0; i < HISTORY; i++) {
    now_ = (now_ + 1) % HISTORY;
    score();
  }
  framesToPrediction_ = 0;
}

void BeatTracker::setPeriod(int period) {
  period_ = period;
  for (int gap = period / 2; gap <= period * 2; gap++) {
    gapWeights_[gap] = bell(logf(float(gap) / period), 1 / TIGHTNESS);
  }
}

// The best score about one period before a moment, now or in the future.
float BeatTracker::continuedScore(int framesAhead) const {
  float best = 0;
  for (int gap = period_ / 2; gap <= period_ * 2; gap++) {
    const int framesAgo = gap - framesAhead;
    const float score = framesAgo >= 0 ? past(scores_, framesAgo) : future_[-framesAgo];
    best = max(best, score * gapWeights_[gap]);
  }
  return best;
}

// Runs halfway between beats: lets the pulse continue by itself to see where the next one falls.
void BeatTracker::predictBeat() {
  int beat = 1;
  float best = -1;
  for (int ahead = 1; ahead <= period_; ahead++) {
    future_[ahead] = continuedScore(ahead);
    const float value = future_[ahead] * bell(ahead - period_ / 2, period_ / 2.0f);
    if (value > best) {
      best = value;
      beat = ahead;
    }
  }
  framesToBeat_ = max(1, beat - LEAD);
  framesToPrediction_ = beat + period_ / 2;
}

// Weighs how well each period fits the onsets against the tempo so far.
void BeatTracker::findTempo() {
  compareWithPast();

  float updated[PERIODS];
  float bestMatch = 0;
  float total = 1e-9f;
  int best = 0;
  for (int i = 0; i < PERIODS; i++) {
    const int period = SHORTEST + i;
    float match = similarity_[period];
    for (int beats = 2; beats <= BEATS_COMPARED; beats++) {
      const float *exact = &similarity_[period * beats];
      match += max(exact[0], max(exact[-1], exact[1]));  // The true period is rarely whole frames.
    }
    match = max(match / BEATS_COMPARED, 0.0f);

    constexpr int REACH = 3 * DRIFT;
    float carried = JUMP;
    for (int j = max(0, i - REACH); j <= min(PERIODS - 1, i + REACH); j++) {
      carried = max(carried, likelihood_[j] * bell(i - j, DRIFT));
    }
    updated[i] = carried * (match + 0.001f) * bell(log2f(float(period) / USUAL_PERIOD), OCTAVE_WIDTH);
    total += updated[i];
    if (i == 0 || updated[i] > updated[best]) {
      best = i;
      bestMatch = match;
    }
  }
  for (int i = 0; i < PERIODS; i++) likelihood_[i] = updated[i] / total;
  const int period = SHORTEST + best;
  const bool isNewTempo = abs(period - period_) > period_ / 10;
  setPeriod(period);
  if (isNewTempo) scoreHistoryAgain();
  confidence_ = min(bestMatch, 1.0f);
}

void BeatTracker::compareWithPast() {
  float mean = 0;
  for (float onset : onsets_) mean += onset / HISTORY;
  float energy = 1e-9f;
  for (int i = 0; i < HISTORY; i++) {
    ordered_[i] = past(onsets_, HISTORY - 1 - i) - mean;
    energy += ordered_[i] * ordered_[i];
  }
  for (int lag = SHORTEST; lag < LAGS; lag++) {
    float sum = 0;
    for (int i = lag; i < HISTORY; i++) sum += ordered_[i] * ordered_[i - lag];
    similarity_[lag] = sum / energy * HISTORY / (HISTORY - lag);
  }
}
