#pragma once

#include <esp_adc/adc_continuous.h>

// Reads an analog microphone in the background, using the ADC's DMA mode.
class Microphone {
public:
  static constexpr int READINGS_PER_SECOND = 16'360;  // What the ESP32 really delivers.

  explicit Microphone(int pin) : pin_(pin) {}

  void begin();

  // The ESP32 locks up if its flash is written while the ADC is streaming, so pause
  // the microphone around anything that saves data.
  void pause();
  void resume();

  bool read(float &millivolts);  // Returns false once it has caught up.

private:
  bool refill();

  static constexpr size_t BLOCK_BYTES = 160;

  const int pin_;
  adc_continuous_handle_t adc_ = nullptr;
  uint8_t block_[BLOCK_BYTES];
  size_t blockLength_ = 0;
  size_t blockPosition_ = 0;
};
