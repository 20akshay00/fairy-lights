#pragma once

#include <Arduino.h>

#include <functional>

#include "LightShow.h"

// Understands the text commands sent by a phone, the dashboard or USB serial.
class Commands {
public:
  using SaveSettings = std::function<bool()>;  // Returns whether it worked.

  Commands(LightShow &show, SaveSettings saveSettings) : show_(show), saveSettings_(saveSettings) {}

  // Applies one command, such as "odds 80", and returns the reply. Empty means no reply.
  String run(String line);

  bool wantsLiveReadings() const { return wantsLiveReadings_; }

private:
  enum class Result { Done, DoneQuietly, Invalid };

  Result apply(const String &name, const String &value);
  Result applyPattern(const String &value);
  bool addStep(const String &value);
  String describe() const;
  String listSettings() const;

  LightShow &show_;
  SaveSettings saveSettings_;
  Pattern incomingPattern_;  // Built up step by step, then swapped in whole.
  bool wantsLiveReadings_ = false;
};
