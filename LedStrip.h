#pragma once

#include <driver/mcpwm_prelude.h>

// How bright each group should look, from 0 (off) to 1 (full).
struct GroupLevels {
  float odds = 0;
  float evens = 0;
};

// Drives a two-group LED strip through an H-bridge. Each polarity lights one
// group, so the groups take turns, fast enough to look simultaneous.
//
// The turns are timed by the MCPWM hardware, with both outputs off for a moment
// at every switch. The outputs are never on together, whatever the CPU is doing.
class LedStrip {
public:
  LedStrip(int oddsPin, int evensPin) : oddsPin_(oddsPin), evensPin_(evensPin) {}

  void begin();
  void show(GroupLevels levels);

private:
  void setSwitchPoints(uint32_t oddsOff, uint32_t evensOn);

  const int oddsPin_;
  const int evensPin_;

  mcpwm_gen_handle_t oddsOutput_ = nullptr;
  mcpwm_gen_handle_t evensOutput_ = nullptr;
  mcpwm_cmpr_handle_t oddsOffPoint_ = nullptr;
  mcpwm_cmpr_handle_t evensOnPoint_ = nullptr;
  uint32_t oddsOff_ = 0;
};
