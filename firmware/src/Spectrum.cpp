#include "Spectrum.h"

#include <Arduino.h>

#include <utility>

Spectrum::Spectrum() {
  for (int i = 0; i < WINDOW; i++) shape_[i] = (1 - cosf(TWO_PI * i / WINDOW)) / 2;
  for (int i = 0; i < BINS; i++) {
    cosine_[i] = cosf(TWO_PI * i / WINDOW);
    sine_[i] = -sinf(TWO_PI * i / WINDOW);
  }
}

// A textbook radix-2 FFT.
void Spectrum::measure(float (&power)[BINS]) {
  float mean = 0;
  for (float reading : recent_) mean += reading / WINDOW;
  for (int i = 0, reversed = 0; i < WINDOW; i++) {
    real_[reversed] = (recent_[(next_ + i) % WINDOW] - mean) * shape_[i];
    imaginary_[reversed] = 0;
    int bit = WINDOW / 2;
    while (reversed & bit) {
      reversed ^= bit;
      bit /= 2;
    }
    reversed |= bit;
  }
  for (int half = 1; half < WINDOW; half *= 2) {
    const int stride = BINS / half;
    for (int start = 0; start < WINDOW; start += 2 * half) {
      for (int k = 0; k < half; k++) {
        const int a = start + k, b = a + half;
        const float c = cosine_[k * stride], s = sine_[k * stride];
        const float re = real_[b] * c - imaginary_[b] * s;
        const float im = real_[b] * s + imaginary_[b] * c;
        real_[b] = real_[a] - re;
        imaginary_[b] = imaginary_[a] - im;
        real_[a] += re;
        imaginary_[a] += im;
      }
    }
  }
  constexpr float MEAN_SQUARE_OF_SHAPE = 0.375;
  constexpr float SCALE = 2 / (MEAN_SQUARE_OF_SHAPE * WINDOW * WINDOW);
  for (int i = 0; i < BINS; i++) power[i] = SCALE * (real_[i] * real_[i] + imaginary_[i] * imaginary_[i]);
}
