#include "SettingsStore.h"

#include <Preferences.h>

#include <type_traits>

namespace {
constexpr char NAMESPACE[] = "led-light";

// Increase the number whenever ShowSettings changes, so old data is not misread.
constexpr char KEY[] = "settings-1";

static_assert(std::is_trivially_copyable<ShowSettings>::value, "Settings are saved byte for byte");
}  // namespace

bool SettingsStore::save(const ShowSettings &settings) {
  Preferences flash;
  if (!flash.begin(NAMESPACE)) return false;
  const bool saved = flash.putBytes(KEY, &settings, sizeof(settings)) == sizeof(settings);
  flash.end();
  return saved;
}

void SettingsStore::load(ShowSettings &settings) {
  Preferences flash;
  constexpr bool READ_ONLY = true;
  if (!flash.begin(NAMESPACE, READ_ONLY)) return;
  if (flash.getBytesLength(KEY) == sizeof(settings)) flash.getBytes(KEY, &settings, sizeof(settings));
  flash.end();
}
