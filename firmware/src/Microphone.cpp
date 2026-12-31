#include "Microphone.h"

#include <Arduino.h>

namespace {
constexpr int REQUESTED_RATE = 20'000;  // The slowest the ESP32's DMA mode accepts.
constexpr size_t BUFFER_BYTES = 4096;  // About 100 ms, to ride out a busy loop().
constexpr float MILLIVOLTS_PER_STEP = 3100.0f / 4095;
}  // namespace

void Microphone::begin() {
  adc_unit_t unit;
  adc_channel_t channel;
  ESP_ERROR_CHECK(adc_continuous_io_to_channel(pin_, &unit, &channel));

  adc_continuous_handle_cfg_t bufferConfig = {};
  bufferConfig.max_store_buf_size = BUFFER_BYTES;
  bufferConfig.conv_frame_size = BLOCK_BYTES;
  ESP_ERROR_CHECK(adc_continuous_new_handle(&bufferConfig, &adc_));

  adc_digi_pattern_config_t input = {};
  input.atten = ADC_ATTEN_DB_12;  // Full 0 to 3.1 V range.
  input.channel = channel;
  input.unit = unit;
  input.bit_width = ADC_BITWIDTH_12;

  adc_continuous_config_t config = {};
  config.pattern_num = 1;
  config.adc_pattern = &input;
  config.sample_freq_hz = REQUESTED_RATE;
  config.conv_mode = ADC_CONV_SINGLE_UNIT_1;
  config.format = ADC_DIGI_OUTPUT_FORMAT_TYPE1;
  ESP_ERROR_CHECK(adc_continuous_config(adc_, &config));
  resume();
}

void Microphone::pause() { ESP_ERROR_CHECK(adc_continuous_stop(adc_)); }

void Microphone::resume() { ESP_ERROR_CHECK(adc_continuous_start(adc_)); }

bool Microphone::read(float &millivolts) {
  if (blockPosition_ >= blockLength_ && !refill()) return false;
  const auto *reading = reinterpret_cast<const adc_digi_output_data_t *>(&block_[blockPosition_]);
  blockPosition_ += SOC_ADC_DIGI_RESULT_BYTES;
  millivolts = reading->type1.data * MILLIVOLTS_PER_STEP;
  return true;
}

bool Microphone::refill() {
  uint32_t length = 0;
  constexpr uint32_t DO_NOT_WAIT = 0;
  if (adc_continuous_read(adc_, block_, sizeof(block_), &length, DO_NOT_WAIT) != ESP_OK) return false;
  blockLength_ = length;
  blockPosition_ = 0;
  return length > 0;
}
