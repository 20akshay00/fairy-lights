#pragma once

// Splits the last few milliseconds of sound into frequencies.
class Spectrum {
public:
  static constexpr int WINDOW = 512;  // Readings; 31 ms.
  static constexpr int BINS = WINDOW / 2;

  Spectrum();
  void add(float reading) {
    recent_[next_] = reading;
    next_ = (next_ + 1) % WINDOW;
  }
  // Fills power with each bin's share of the mean square, so sums of bins give RMS squared.
  void measure(float (&power)[BINS]);

private:
  float recent_[WINDOW] = {};
  int next_ = 0;
  float shape_[WINDOW];  // Fades the ends of the window, so they do not look like clicks.
  float cosine_[BINS], sine_[BINS];
  float real_[WINDOW], imaginary_[WINDOW];
};
