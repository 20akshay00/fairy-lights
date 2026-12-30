#include "LedStrip.h"

#include <Arduino.h>

// The timer counts from 0 up to PEAK and back down, once per cycle:
//
//   count  0 ........ oddsOff .. evensOn ........ PEAK
//          [ odds lit ]   (gap)   [   evens lit   ]
//
// The same points apply on the way down, so keeping evensOn at least GAP above
// oddsOff leaves a gap at both switches.
namespace {
constexpr uint32_t TICKS_PER_SECOND = 10'000'000;
constexpr uint32_t CYCLES_PER_SECOND = 1000;
constexpr uint32_t TICKS_PER_CYCLE = TICKS_PER_SECOND / CYCLES_PER_SECOND;
constexpr uint32_t PEAK = TICKS_PER_CYCLE / 2;
constexpr uint32_t GAP = 50 * (TICKS_PER_SECOND / 1'000'000);  // 50 us

// Switch points stay off the timer's end points, where events would coincide.
constexpr uint32_t FIRST_POINT = 1;
constexpr uint32_t LAST_POINT = PEAK - 1;
constexpr uint32_t LIT_TICKS = LAST_POINT - FIRST_POINT - GAP;

// Eyes are more sensitive to changes in dim light; squaring evens out fades.
float toLightOutput(float level) {
  level = constrain(level, 0.0f, 1.0f);
  return level * level;
}

void enableOutput(mcpwm_gen_handle_t output, bool enabled) {
  constexpr int FORCE_LOW = 0;
  constexpr int FOLLOW_TIMER = -1;
  ESP_ERROR_CHECK(mcpwm_generator_set_force_level(output, enabled ? FOLLOW_TIMER : FORCE_LOW, true));
}

void switchAt(mcpwm_gen_handle_t output, mcpwm_cmpr_handle_t point,
              mcpwm_generator_action_t whenCountingUp, mcpwm_generator_action_t whenCountingDown) {
  ESP_ERROR_CHECK(mcpwm_generator_set_action_on_compare_event(
      output, MCPWM_GEN_COMPARE_EVENT_ACTION(MCPWM_TIMER_DIRECTION_UP, point, whenCountingUp)));
  ESP_ERROR_CHECK(mcpwm_generator_set_action_on_compare_event(
      output, MCPWM_GEN_COMPARE_EVENT_ACTION(MCPWM_TIMER_DIRECTION_DOWN, point, whenCountingDown)));
}
}  // namespace

void LedStrip::begin() {
  mcpwm_timer_config_t timerConfig = {};
  timerConfig.clk_src = MCPWM_TIMER_CLK_SRC_DEFAULT;
  timerConfig.resolution_hz = TICKS_PER_SECOND;
  timerConfig.count_mode = MCPWM_TIMER_COUNT_MODE_UP_DOWN;
  timerConfig.period_ticks = TICKS_PER_CYCLE;
  mcpwm_timer_handle_t timer;
  ESP_ERROR_CHECK(mcpwm_new_timer(&timerConfig, &timer));

  mcpwm_operator_config_t operatorConfig = {};
  mcpwm_oper_handle_t oper;
  ESP_ERROR_CHECK(mcpwm_new_operator(&operatorConfig, &oper));
  ESP_ERROR_CHECK(mcpwm_operator_connect_timer(oper, timer));

  mcpwm_comparator_config_t pointConfig = {};
  pointConfig.flags.update_cmp_on_tez = true;  // Apply changes between cycles.
  ESP_ERROR_CHECK(mcpwm_new_comparator(oper, &pointConfig, &oddsOffPoint_));
  ESP_ERROR_CHECK(mcpwm_new_comparator(oper, &pointConfig, &evensOnPoint_));
  ESP_ERROR_CHECK(mcpwm_comparator_set_compare_value(oddsOffPoint_, FIRST_POINT));
  ESP_ERROR_CHECK(mcpwm_comparator_set_compare_value(evensOnPoint_, LAST_POINT));
  oddsOff_ = FIRST_POINT;

  mcpwm_generator_config_t outputConfig = {};
  outputConfig.gen_gpio_num = oddsPin_;
  ESP_ERROR_CHECK(mcpwm_new_generator(oper, &outputConfig, &oddsOutput_));
  outputConfig.gen_gpio_num = evensPin_;
  ESP_ERROR_CHECK(mcpwm_new_generator(oper, &outputConfig, &evensOutput_));
  enableOutput(oddsOutput_, false);
  enableOutput(evensOutput_, false);

  switchAt(oddsOutput_, oddsOffPoint_, MCPWM_GEN_ACTION_LOW, MCPWM_GEN_ACTION_HIGH);
  switchAt(evensOutput_, evensOnPoint_, MCPWM_GEN_ACTION_HIGH, MCPWM_GEN_ACTION_LOW);

  ESP_ERROR_CHECK(mcpwm_timer_enable(timer));
  ESP_ERROR_CHECK(mcpwm_timer_start_stop(timer, MCPWM_TIMER_START_NO_STOP));
}

void LedStrip::show(GroupLevels levels) {
  float odds = toLightOutput(levels.odds);
  float evens = toLightOutput(levels.evens);

  // The groups share each cycle. If they ask for more than all of it, dim both
  // equally to keep their balance.
  const float total = odds + evens;
  if (total > 1) {
    odds /= total;
    evens /= total;
  }

  const uint32_t oddsTicks = odds * LIT_TICKS;
  const uint32_t evensTicks = evens * LIT_TICKS;
  setSwitchPoints(FIRST_POINT + oddsTicks, LAST_POINT - evensTicks);
  enableOutput(oddsOutput_, oddsTicks > 0);
  enableOutput(evensOutput_, evensTicks > 0);
}

// A cycle may start between the two writes, so make room before using it: move
// the point that widens the gap first.
void LedStrip::setSwitchPoints(uint32_t oddsOff, uint32_t evensOn) {
  const bool oddsShrinking = oddsOff < oddsOff_;
  if (oddsShrinking) ESP_ERROR_CHECK(mcpwm_comparator_set_compare_value(oddsOffPoint_, oddsOff));
  ESP_ERROR_CHECK(mcpwm_comparator_set_compare_value(evensOnPoint_, evensOn));
  if (!oddsShrinking) ESP_ERROR_CHECK(mcpwm_comparator_set_compare_value(oddsOffPoint_, oddsOff));
  oddsOff_ = oddsOff;
}
