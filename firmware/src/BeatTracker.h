#pragma once

// Finds the pulse of the music, and keeps it going through passages where it is hard to hear.
//
// Works out the tempo from how the onsets (sudden rises in sound) repeat, then places each beat
// about one period after the last, where the onsets are strongest. The method is that of BTrack
// (Stark, Davies and Plumbley, 2009), which needs only the past and so works live.
class BeatTracker {
public:
  BeatTracker() { setPeriod(50); }

  // Call once per frame with how much new sound starts in it. Returns true on a beat.
  bool feed(float onset);

  // How regularly the onsets repeat, from 0 to 1. Music is mostly above 0.1, noise below.
  float confidence() const { return confidence_; }

private:
  static constexpr int HISTORY = 512;  // Frames; about 5 seconds.
  static constexpr int SHORTEST = 30;  // Frames per beat: 200 beats a minute.
  static constexpr int LONGEST = 100;  // 60 beats a minute.
  static constexpr int PERIODS = LONGEST - SHORTEST + 1;
  static constexpr int BEATS_COMPARED = 4;
  static constexpr int LAGS = LONGEST * BEATS_COMPARED + 2;

  float past(const float *history, int framesAgo) const { return history[(now_ - framesAgo + HISTORY) % HISTORY]; }
  void setPeriod(int period);
  void score();
  void scoreHistoryAgain();
  float continuedScore(int framesAhead) const;
  void predictBeat();
  void findTempo();
  void compareWithPast();

  float onsets_[HISTORY] = {};
  float scores_[HISTORY] = {};         // How well a beat at each moment would continue the pulse.
  float future_[LONGEST + 1] = {};     // The same for the coming frames, if no new sound started.
  float gapWeights_[2 * LONGEST + 1];  // How believable each gap between two beats is.
  float ordered_[HISTORY];             // The onsets, oldest first.
  float similarity_[LAGS] = {};        // How alike the onsets are to themselves, this many frames apart.
  float likelihood_[PERIODS] = {};     // How believable each period is.

  int now_ = 0;
  int period_;  // Frames per beat.
  int framesToTempo_ = 0;
  int framesToPrediction_ = 0;
  int framesToBeat_ = 0;
  float confidence_ = 0;
};
