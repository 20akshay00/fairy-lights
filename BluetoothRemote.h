#pragma once

#include <Arduino.h>

class BLECharacteristic;

// Exchanges lines of text with a phone over Bluetooth Low Energy, using the
// Nordic UART service that common Bluetooth terminal apps support.
class BluetoothRemote {
public:
  void begin(const char *deviceName);
  bool receive(String &line);  // Returns false if nothing is waiting.
  void send(const String &text);

private:
  BLECharacteristic *toPhone_ = nullptr;
};
