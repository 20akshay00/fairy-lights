package io.github.fairylights;

import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONObject;

/**
 * Connects the dashboard to the app. The page calls these methods as window.AndroidLight
 * and gets its answers through window.onAndroidLight (see js/bluetooth-android.js).
 */
final class LightBridge implements BluetoothLight.Listener {
    static final String NAME = "AndroidLight";

    private final MainActivity activity;
    private final WebView page;
    private final BluetoothLight light;

    LightBridge(MainActivity activity, WebView page) {
        this.activity = activity;
        this.page = page;
        this.light = new BluetoothLight(activity, this);
    }

    @JavascriptInterface
    public boolean isBluetoothOn() {
        return BluetoothLight.isBluetoothOn(activity);
    }

    @JavascriptInterface
    public void open() {
        activity.runOnUiThread(() -> activity.askForBluetooth(isAllowed -> {
            if (isAllowed) light.open();
            else onFailed("Allow the app to find nearby devices in Android's settings.");
        }));
    }

    @JavascriptInterface
    public void write(String text) {
        activity.runOnUiThread(() -> light.write(text));
    }

    @JavascriptInterface
    public void close() {
        activity.runOnUiThread(light::close);
    }

    @JavascriptInterface
    public void saveFile(String name, String text) {
        activity.runOnUiThread(() -> activity.saveFile(name, text));
    }

    @Override public void onOpened() { tellPage("opened", ""); }
    @Override public void onWritten() { tellPage("written", ""); }
    @Override public void onFailed(String reason) { tellPage("failed", reason); }
    @Override public void onText(String text) { tellPage("text", text); }
    @Override public void onLost() { tellPage("lost", ""); }

    private void tellPage(String type, String detail) {
        page.evaluateJavascript("onAndroidLight(" + JSONObject.quote(type) + "," + JSONObject.quote(detail) + ")", null);
    }
}
