#include "LightShow.h"

namespace {
struct EffectName {
  Effect effect;
  const char *name;
};

constexpr EffectName EFFECT_NAMES[] = {
    {Effect::Steady, "steady"},   {Effect::Fade, "fade"},       {Effect::Alternate, "alternate"},
    {Effect::Strobe, "strobe"},   {Effect::Pattern, "pattern"}, {Effect::Music, "music"},
    {Effect::Split, "split"},     {Effect::Beats, "beats"},
};

MusicLights::Style styleOf(Effect effect) {
  if (effect == Effect::Split) return MusicLights::Style::Split;
  if (effect == Effect::Beats) return MusicLights::Style::Beats;
  return MusicLights::Style::Together;
}

GroupLevels crossfade(float cycle) {
  const float odds = (1 + cosf(cycle * TWO_PI)) / 2;
  return {odds, 1 - odds};
}
}  // namespace

const char *nameOf(Effect effect) {
  for (const auto &entry : EFFECT_NAMES) {
    if (entry.effect == effect) return entry.name;
  }
  return "unknown";
}

bool findEffect(const String &name, Effect &found) {
  for (const auto &entry : EFFECT_NAMES) {
    if (name == entry.name) {
      found = entry.effect;
      return true;
    }
  }
  return false;
}

void LightShow::hear(const SoundFrame &frame) {
  musicLevels_ = musicLights_.respond(frame, styleOf(settings.effect), settings.music);
}

GroupLevels LightShow::advance(float seconds) {
  cycle_ = fmodf(cycle_ + seconds * settings.speed, 1.0f);
  const float patternLength = settings.pattern.duration();
  patternSeconds_ = patternLength > 0 ? fmodf(patternSeconds_ + seconds, patternLength) : 0;
  if (!settings.isOn) return {0, 0};

  const GroupLevels levels = effectLevels();
  return {levels.odds * settings.brightness.odds, levels.evens * settings.brightness.evens};
}

// The effect's levels right now, before the brightness settings.
GroupLevels LightShow::effectLevels() {
  const bool firstHalf = cycle_ < 0.5f;
  switch (settings.effect) {
    case Effect::Steady:
      return {1, 1};
    case Effect::Fade:
      return crossfade(cycle_);
    case Effect::Alternate:
      return firstHalf ? GroupLevels{1, 0} : GroupLevels{0, 1};
    case Effect::Strobe:
      return firstHalf ? GroupLevels{1, 1} : GroupLevels{0, 0};
    case Effect::Pattern:
      return settings.pattern.levelsAt(patternSeconds_);
    case Effect::Music:
    case Effect::Split:
    case Effect::Beats:
      return musicLevels_;
  }
  return {0, 0};
}
