#pragma once

#include "LedStrip.h"

struct PatternStep {
  float seconds;
  GroupLevels levels;
  bool fadesToNext;  // Glide into the next step instead of jumping.
};

// A sequence of steps that repeats. Plain data, so it can be saved as it is.
struct Pattern {
  static constexpr int MAX_STEPS = 48;
  static constexpr float MIN_STEP_SECONDS = 0.02;
  static constexpr float MAX_STEP_SECONDS = 10;

  PatternStep steps[MAX_STEPS];
  int length = 0;

  bool add(const PatternStep &step);  // Returns false if the pattern is full.
  float duration() const;
  GroupLevels levelsAt(float seconds) const;  // Expects 0 <= seconds < duration().
};
