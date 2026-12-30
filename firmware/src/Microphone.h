#pragma once

#include <esp_adc/adc_continuous.h>

// One millisecond of sound, in millivolts at the pin.
struct SoundSample {
  float average;  // Carries the bass and mids.
  float spread;   // How much the signal moved within the millisecond: the treble.
};

// Reads an analog microphone in the background, using the ADC's DMA mode.
class Microphone {
public:
  explicit Microphone(int pin) : pin_(pin) {}

  void begin();

  // The ESP32 locks up if its flash is written while the ADC is streaming, so pause
  // the microphone around anything that saves data.
  void pause();
  void resume();

  bool read(SoundSample &sample);  // Returns false once it has caught up.

private:
  bool refill();

  static constexpr size_t BLOCK_BYTES = 160;

  const int pin_;
  adc_continuous_handle_t adc_ = nullptr;
  uint8_t block_[BLOCK_BYTES];
  size_t blockLength_ = 0;
  size_t blockPosition_ = 0;

  uint32_t sum_ = 0;
  uint32_t sumOfSquares_ = 0;
  int count_ = 0;
};
