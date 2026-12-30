#include "Pattern.h"

namespace {
float between(float from, float to, float progress) { return from + (to - from) * progress; }
}  // namespace

bool Pattern::add(const PatternStep &step) {
  if (length == MAX_STEPS) return false;
  steps[length++] = step;
  return true;
}

float Pattern::duration() const {
  float total = 0;
  for (int i = 0; i < length; i++) total += steps[i].seconds;
  return total;
}

GroupLevels Pattern::levelsAt(float seconds) const {
  for (int i = 0; i < length; i++) {
    const PatternStep &step = steps[i];
    if (seconds >= step.seconds) {
      seconds -= step.seconds;
      continue;
    }
    if (!step.fadesToNext) return step.levels;
    const GroupLevels &next = steps[(i + 1) % length].levels;
    const float progress = seconds / step.seconds;
    return {between(step.levels.odds, next.odds, progress), between(step.levels.evens, next.evens, progress)};
  }
  return {0, 0};
}
