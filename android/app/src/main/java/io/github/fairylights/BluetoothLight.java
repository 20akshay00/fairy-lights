package io.github.fairylights;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

/**
 * A Bluetooth Low Energy connection to the light, carrying text through the Nordic UART
 * service. Call it on the main thread; it reports back there too. MainActivity asks for
 * the permissions before using it.
 */
@SuppressLint("MissingPermission")
@SuppressWarnings("deprecation") // The replacements need Android 13.
final class BluetoothLight {
    interface Listener {
        void onOpened();
        void onWritten();
        void onFailed(String reason);  // Opening or writing did not work.
        void onText(String text);
        void onLost();  // An open connection dropped.
    }

    private static final UUID SERVICE = UUID.fromString("6e400001-b5a3-f393-e0a9-e50e24dcca9e");
    private static final UUID TO_LIGHT = UUID.fromString("6e400002-b5a3-f393-e0a9-e50e24dcca9e");
    private static final UUID FROM_LIGHT = UUID.fromString("6e400003-b5a3-f393-e0a9-e50e24dcca9e");
    private static final UUID NOTIFICATION_SETTING = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");

    private static final long OPEN_TIMEOUT_MS = 15_000;
    private static final long RETRY_DELAY_MS = 500;
    private static final int PACKET_BYTES = 185;

    private final Context context;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable giveUp = () -> fail("No lights found nearby.");
    private final Runnable connect = this::connect;

    private BluetoothLeScanner scanner;  // Set while scanning.
    private BluetoothDevice device;      // The light to return to after losing the connection.
    private BluetoothGatt gatt;
    private BluetoothGattCharacteristic toLight;
    private boolean isOpen;
    private boolean mayRetry;

    BluetoothLight(Context context, Listener listener) {
        this.context = context;
        this.listener = listener;
    }

    static boolean isBluetoothOn(Context context) {
        BluetoothAdapter adapter = context.getSystemService(BluetoothManager.class).getAdapter();
        return adapter != null && adapter.isEnabled();
    }

    void open() {
        release();
        if (!isBluetoothOn(context)) {
            listener.onFailed("Bluetooth is off.");
            return;
        }
        mayRetry = true;
        main.postDelayed(giveUp, OPEN_TIMEOUT_MS);
        if (device != null) connect();
        else scan();
    }

    void write(String text) {
        if (!isOpen) {
            listener.onFailed("Not connected.");
            return;
        }
        toLight.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
        toLight.setValue(text.getBytes(StandardCharsets.UTF_8));
        if (!gatt.writeCharacteristic(toLight)) listener.onFailed("The phone's Bluetooth is busy.");
    }

    void close() {
        release();
        device = null;
    }

    private void scan() {
        scanner = context.getSystemService(BluetoothManager.class).getAdapter().getBluetoothLeScanner();
        List<ScanFilter> lights = List.of(new ScanFilter.Builder().setServiceUuid(new ParcelUuid(SERVICE)).build());
        ScanSettings fast = new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build();
        scanner.startScan(lights, fast, scanCallback);
    }

    private void stopScan() {
        if (scanner != null && isBluetoothOn(context)) scanner.stopScan(scanCallback);
        scanner = null;
    }

    private void connect() {
        gatt = device.connectGatt(context, false, gattCallback, BluetoothDevice.TRANSPORT_LE);
    }

    private void fail(String reason) {
        close();
        listener.onFailed(reason);
    }

    private void release() {
        main.removeCallbacks(giveUp);
        main.removeCallbacks(connect);
        stopScan();
        isOpen = false;
        toLight = null;
        if (gatt == null) return;
        gatt.disconnect();
        gatt.close();
        gatt = null;
    }

    private void handleDisconnect() {
        boolean wasOpen = isOpen;
        if (wasOpen) {
            release();
            listener.onLost();
        } else if (mayRetry) {  // Android's first attempt often fails for no clear reason.
            mayRetry = false;
            gatt.close();
            gatt = null;
            main.postDelayed(connect, RETRY_DELAY_MS);
        } else {
            fail("The lights did not accept the connection.");
        }
    }

    private void subscribe() {
        BluetoothGattService service = gatt.getService(SERVICE);
        BluetoothGattCharacteristic fromLight = service == null ? null : service.getCharacteristic(FROM_LIGHT);
        toLight = service == null ? null : service.getCharacteristic(TO_LIGHT);
        BluetoothGattDescriptor setting = fromLight == null ? null : fromLight.getDescriptor(NOTIFICATION_SETTING);
        if (toLight == null || setting == null) {
            fail("This device is not a fairy light.");
            return;
        }
        gatt.setCharacteristicNotification(fromLight, true);
        setting.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);
        if (!gatt.writeDescriptor(setting)) fail("The phone's Bluetooth is busy.");
    }

    private final ScanCallback scanCallback = new ScanCallback() {
        @Override
        public void onScanResult(int type, ScanResult result) {
            main.post(() -> {
                if (scanner == null) return;  // Already found one, or cancelled.
                stopScan();
                device = result.getDevice();
                connect();
            });
        }

        @Override
        public void onScanFailed(int error) {
            main.post(() -> fail("The phone could not search for lights (error " + error + ")."));
        }
    };

    private final BluetoothGattCallback gattCallback = new BluetoothGattCallback() {
        /** Moves to the main thread and drops events from connections already closed. */
        private void handle(BluetoothGatt source, Runnable action) {
            main.post(() -> {
                if (source == gatt) action.run();
            });
        }

        @Override
        public void onConnectionStateChange(BluetoothGatt source, int status, int state) {
            handle(source, () -> {
                if (state == BluetoothProfile.STATE_DISCONNECTED) handleDisconnect();
                else if (state == BluetoothProfile.STATE_CONNECTED && !source.requestMtu(PACKET_BYTES)) source.discoverServices();
            });
        }

        @Override
        public void onMtuChanged(BluetoothGatt source, int mtu, int status) {
            handle(source, source::discoverServices);
        }

        @Override
        public void onServicesDiscovered(BluetoothGatt source, int status) {
            handle(source, BluetoothLight.this::subscribe);
        }

        @Override
        public void onDescriptorWrite(BluetoothGatt source, BluetoothGattDescriptor descriptor, int status) {
            handle(source, () -> {
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    fail("The lights did not accept the connection.");
                    return;
                }
                main.removeCallbacks(giveUp);
                isOpen = true;
                listener.onOpened();
            });
        }

        @Override
        public void onCharacteristicWrite(BluetoothGatt source, BluetoothGattCharacteristic characteristic, int status) {
            handle(source, () -> {
                if (status == BluetoothGatt.GATT_SUCCESS) listener.onWritten();
                else listener.onFailed("The lights did not receive that (error " + status + ").");
            });
        }

        @Override
        public void onCharacteristicChanged(BluetoothGatt source, BluetoothGattCharacteristic characteristic) {
            String text = new String(characteristic.getValue(), StandardCharsets.UTF_8);
            handle(source, () -> listener.onText(text));
        }
    };
}
