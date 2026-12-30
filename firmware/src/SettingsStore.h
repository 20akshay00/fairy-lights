#pragma once

#include "LightShow.h"

// Keeps the settings in the ESP32's flash, so they survive a power cut.
namespace SettingsStore {
bool save(const ShowSettings &settings);
void load(ShowSettings &settings);  // Leaves the settings alone if none are saved.
}  // namespace SettingsStore
