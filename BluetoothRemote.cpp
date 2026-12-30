#include "BluetoothRemote.h"

#include <BLE2902.h>
#include <BLEDevice.h>

namespace {
constexpr char SERVICE_UUID[] = "6E400001-B5A3-F393-E0A9-E50E24DCCA9E";
constexpr char FROM_PHONE_UUID[] = "6E400002-B5A3-F393-E0A9-E50E24DCCA9E";
constexpr char TO_PHONE_UUID[] = "6E400003-B5A3-F393-E0A9-E50E24DCCA9E";

constexpr size_t MAX_LINE_LENGTH = 64;
constexpr size_t MAX_WAITING_LINES = 16;
constexpr size_t MAX_NOTIFICATION_LENGTH = 20;  // Every phone accepts this size.

struct Line {
  char text[MAX_LINE_LENGTH];
};

// Bluetooth callbacks run in their own task; the queue hands lines to loop().
QueueHandle_t waitingLines;

class LineReceiver : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *fromPhone) override {
    Line line;
    strlcpy(line.text, fromPhone->getValue().c_str(), sizeof(line.text));
    xQueueSend(waitingLines, &line, 0);
  }
};
}  // namespace

void BluetoothRemote::begin(const char *deviceName) {
  waitingLines = xQueueCreate(MAX_WAITING_LINES, sizeof(Line));

  BLEDevice::init(deviceName);
  BLEServer *server = BLEDevice::createServer();
  server->advertiseOnDisconnect(true);

  BLEService *service = server->createService(SERVICE_UUID);
  toPhone_ = service->createCharacteristic(TO_PHONE_UUID, BLECharacteristic::PROPERTY_NOTIFY);
  toPhone_->addDescriptor(new BLE2902());  // Lets the phone subscribe to replies.
  service
      ->createCharacteristic(FROM_PHONE_UUID,
                             BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR)
      ->setCallbacks(new LineReceiver());
  service->start();

  BLEAdvertising *advertising = BLEDevice::getAdvertising();
  advertising->addServiceUUID(SERVICE_UUID);
  advertising->setScanResponse(true);  // The name does not fit beside the UUID.
  BLEDevice::startAdvertising();
}

bool BluetoothRemote::receive(String &line) {
  Line received;
  if (xQueueReceive(waitingLines, &received, 0) != pdTRUE) return false;
  line = received.text;
  return true;
}

void BluetoothRemote::send(const String &text) {
  const String message = text + "\n";
  for (size_t start = 0; start < message.length(); start += MAX_NOTIFICATION_LENGTH) {
    toPhone_->setValue(message.substring(start, start + MAX_NOTIFICATION_LENGTH));
    toPhone_->notify();
  }
}
