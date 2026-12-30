#include "Commands.h"

namespace {
const char HELP[] =
    "Try: on | off | odds 0-100 | evens 0-100 | both 0-100 | "
    "effect steady/fade/alternate/strobe/pattern/music/split/beats | speed 0.1-10 | "
    "basslow, basshigh, bassgate, treblegate, smoothing, fade, glow, sensitivity | "
    "save | status | settings";

constexpr float PERCENT = 0.01;

// A setting that takes a number, in the units people type.
struct NumberSetting {
  const char *name;
  float min;
  float max;
  float scale;  // Multiplies the typed number to give the stored value.
  float ShowSettings::*topLevel;
  float GroupLevels::*brightness;
  float MusicSettings::*music;

  float &valueIn(ShowSettings &settings) const {
    if (brightness) return settings.brightness.*brightness;
    if (music) return settings.music.*music;
    return settings.*topLevel;
  }
};

constexpr NumberSetting NUMBER_SETTINGS[] = {
    {"odds", 0, 100, PERCENT, nullptr, &GroupLevels::odds, nullptr},
    {"evens", 0, 100, PERCENT, nullptr, &GroupLevels::evens, nullptr},
    {"speed", ShowSettings::MIN_SPEED, ShowSettings::MAX_SPEED, 1, &ShowSettings::speed, nullptr, nullptr},
    {"basslow", 20, 200, 1, nullptr, nullptr, &MusicSettings::bassLowHz},
    {"basshigh", 80, 450, 1, nullptr, nullptr, &MusicSettings::bassHighHz},
    {"bassgate", 0, 100, 1, nullptr, nullptr, &MusicSettings::bassGate},
    {"treblegate", 0, 100, 1, nullptr, nullptr, &MusicSettings::trebleGate},
    {"smoothing", 0, 100, PERCENT, nullptr, nullptr, &MusicSettings::smoothing},
    {"fade", 50, 3000, 1, nullptr, nullptr, &MusicSettings::fadeMs},
    {"glow", 0, 100, PERCENT, nullptr, nullptr, &MusicSettings::glow},
    {"sensitivity", 0, 100, PERCENT, nullptr, nullptr, &MusicSettings::sensitivity},
};

bool parseNumber(const String &text, float min, float max, float &number) {
  char *end;
  const float parsed = strtof(text.c_str(), &end);
  const bool isNumber = !text.isEmpty() && *end == '\0';
  if (!isNumber || !(parsed >= min && parsed <= max)) return false;
  number = parsed;
  return true;
}

const NumberSetting *findNumberSetting(const String &name) {
  for (const auto &setting : NUMBER_SETTINGS) {
    if (name == setting.name) return &setting;
  }
  return nullptr;
}

bool setNumber(const NumberSetting &setting, const String &text, ShowSettings &settings) {
  float number;
  if (!parseNumber(text, setting.min, setting.max, number)) return false;
  setting.valueIn(settings) = number * setting.scale;
  return true;
}
}  // namespace

String Commands::run(String line) {
  line.trim();
  line.toLowerCase();
  const int space = line.indexOf(' ');
  const String name = space < 0 ? line : line.substring(0, space);
  String value = space < 0 ? "" : line.substring(space + 1);
  value.trim();

  if (name == "settings") return listSettings();
  if (name == "save") return saveSettings_() ? "Saved" : "Could not save";

  switch (apply(name, value)) {
    case Result::Done:
      return describe();
    case Result::DoneQuietly:
      return "";
    case Result::Invalid:
      break;
  }
  return HELP;
}

Commands::Result Commands::apply(const String &name, const String &value) {
  const auto doneIf = [](bool valid) { return valid ? Result::Done : Result::Invalid; };
  ShowSettings &settings = show_.settings;

  if (name == "status") return Result::Done;
  if (name == "on" || name == "off") {
    settings.isOn = name == "on";
    return Result::Done;
  }
  if (name == "effect") return doneIf(findEffect(value, settings.effect));
  if (name == "both") {
    return doneIf(setNumber(*findNumberSetting("odds"), value, settings) &&
                  setNumber(*findNumberSetting("evens"), value, settings));
  }
  if (name == "step") return addStep(value) ? Result::DoneQuietly : Result::Invalid;
  if (name == "pattern") return applyPattern(value);
  if (name == "live") {
    wantsLiveReadings_ = value == "on";
    return Result::DoneQuietly;
  }
  const NumberSetting *setting = findNumberSetting(name);
  return doneIf(setting && setNumber(*setting, value, settings));
}

// A pattern arrives as "pattern new", then its steps, then "pattern done <steps>".
// The count catches lost steps, so a damaged pattern never replaces a good one.
Commands::Result Commands::applyPattern(const String &value) {
  if (value == "new") {
    incomingPattern_.length = 0;
    return Result::DoneQuietly;
  }
  int expected;
  if (sscanf(value.c_str(), "done %d", &expected) != 1) return Result::Invalid;
  if (expected < 1 || expected != incomingPattern_.length) return Result::Invalid;
  show_.settings.pattern = incomingPattern_;
  return Result::Done;
}

// "step <ms> <odds> <evens> <hold or glide>"
bool Commands::addStep(const String &value) {
  int ms, odds, evens;
  char ending[8];
  if (sscanf(value.c_str(), "%d %d %d %7s", &ms, &odds, &evens, ending) != 4) return false;

  const float seconds = ms / 1000.0f;
  const auto isPercent = [](int number) { return number >= 0 && number <= 100; };
  const bool glides = strcmp(ending, "glide") == 0;
  const bool valid = seconds >= Pattern::MIN_STEP_SECONDS && seconds <= Pattern::MAX_STEP_SECONDS &&
                     isPercent(odds) && isPercent(evens) && (glides || strcmp(ending, "hold") == 0);
  return valid && incomingPattern_.add({seconds, {odds * PERCENT, evens * PERCENT}, glides});
}

String Commands::describe() const {
  const ShowSettings &settings = show_.settings;
  return String(settings.isOn ? "on" : "off") + ", " + nameOf(settings.effect) +
         ", odds " + lroundf(settings.brightness.odds / PERCENT) +
         ", evens " + lroundf(settings.brightness.evens / PERCENT) +
         ", speed " + String(settings.speed, 1);
}

// One "=name value" line per setting, for the dashboard.
String Commands::listSettings() const {
  ShowSettings &settings = show_.settings;
  String list = String("=power ") + (settings.isOn ? "on" : "off") + "\n=effect " + nameOf(settings.effect);
  for (const auto &setting : NUMBER_SETTINGS) {
    list += String("\n=") + setting.name + " " + String(setting.valueIn(settings) / setting.scale, 1);
  }
  return list + "\n=end";
}
