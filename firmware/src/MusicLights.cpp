#include "MusicLights.h"

#include <Arduino.h>

namespace {
constexpr float FRAME_MS = SoundFrame::SECONDS * 1000;
constexpr float GLOW_LASTS_SECONDS = 3;  // Bridges short pauses in a song.

float afterFading(float level, float fadeMs) { return level * expf(-FRAME_MS / fadeMs); }
}  // namespace

float LoudnessFollower::follow(float loudness, float gate, float fadeMs) {
  if (quiet_ < 0) quiet_ = loud_ = loudness;

  // Quickly notice new extremes, then slowly forget them.
  quiet_ += (loudness - quiet_) * (loudness < quiet_ ? 0.1f : 0.001f);
  loud_ = max(loudness, loud_ - (loud_ - quiet_) * 0.003f);

  // A minimum range stops the noise of a quiet room from filling the scale.
  const float range = max(max(loud_ - quiet_, 0.15f * quiet_), 0.3f);
  const float level = loudness < gate ? 0 : constrain((loudness - quiet_) / range, 0.0f, 1.0f);
  light_ = max(level, afterFading(light_, fadeMs));
  return light_;
}

GroupLevels MusicLights::flashOnBeats(bool isBeat, float fadeMs) {
  flash_ = afterFading(flash_, fadeMs);
  if (isBeat) {
    flash_ = 1;
    oddsTurn_ = !oddsTurn_;
  }
  return oddsTurn_ ? GroupLevels{flash_, 0} : GroupLevels{0, flash_};
}

GroupLevels MusicLights::respond(const SoundFrame &frame, Style style, const MusicSettings &settings) {
  const float bass = bass_.follow(frame.bass, settings.bassGate, settings.fadeMs);
  const float treble = treble_.follow(frame.treble, settings.trebleGate, settings.fadeMs);
  const GroupLevels flash = flashOnBeats(frame.isBeat, settings.fadeMs);

  secondsOfQuiet_ = frame.bass >= settings.bassGate ? 0 : secondsOfQuiet_ + SoundFrame::SECONDS;
  const float glow = secondsOfQuiet_ < GLOW_LASTS_SECONDS ? settings.glow : 0;

  // Treble counts for less, so that the kick drum still stands out.
  const float together = max(bass, 0.7f * treble);
  GroupLevels levels = {together, together};
  if (style == Style::Split) levels = {treble, bass};
  if (style == Style::Beats) levels = flash;
  return {max(levels.odds, glow), max(levels.evens, glow)};
}
