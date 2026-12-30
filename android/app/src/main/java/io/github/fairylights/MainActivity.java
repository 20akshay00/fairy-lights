package io.github.fairylights;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.widget.Toast;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.function.Consumer;

/** Shows the dashboard, and does what a page cannot: permissions and file pickers. */
public final class MainActivity extends Activity {
    private static final int BLUETOOTH_REQUEST = 1;
    private static final int OPEN_FILE_REQUEST = 2;
    private static final int SAVE_FILE_REQUEST = 3;

    private WebView page;
    private LightBridge bridge;
    private Consumer<Boolean> bluetoothAnswer;
    private ValueCallback<Uri[]> chosenFile;
    private String textToSave;

    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedState) {
        super.onCreate(savedState);
        page = new WebView(this);
        page.setBackgroundColor(getColor(R.color.night));
        page.getSettings().setJavaScriptEnabled(true);
        page.getSettings().setDomStorageEnabled(true);  // Saved patterns.
        page.setWebViewClient(new DashboardFiles(getAssets()));
        page.setWebChromeClient(new FilePicker());
        bridge = new LightBridge(this, page);
        page.addJavascriptInterface(bridge, LightBridge.NAME);
        setContentView(page);
        page.loadUrl(DashboardFiles.HOME);
    }

    @Override
    protected void onDestroy() {
        bridge.close();
        page.destroy();
        super.onDestroy();
    }

    void askForBluetooth(Consumer<Boolean> answer) {
        String[] needed = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                ? new String[] {Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT}
                : new String[] {Manifest.permission.ACCESS_FINE_LOCATION};
        for (String permission : needed) {
            if (checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) {
                bluetoothAnswer = answer;
                requestPermissions(needed, BLUETOOTH_REQUEST);
                return;
            }
        }
        answer.accept(true);
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        if (request != BLUETOOTH_REQUEST || bluetoothAnswer == null) return;
        boolean isAllowed = results.length > 0;
        for (int result : results) isAllowed &= result == PackageManager.PERMISSION_GRANTED;
        Consumer<Boolean> answer = bluetoothAnswer;
        bluetoothAnswer = null;
        answer.accept(isAllowed);
    }

    void saveFile(String name, String text) {
        textToSave = text;
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("application/json")
                .putExtra(Intent.EXTRA_TITLE, name);
        try {
            startActivityForResult(intent, SAVE_FILE_REQUEST);
        } catch (ActivityNotFoundException noFileApp) {
            show("This phone has no app for saving files.");
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        Uri file = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == OPEN_FILE_REQUEST && chosenFile != null) {
            chosenFile.onReceiveValue(file == null ? null : new Uri[] {file});
            chosenFile = null;
        } else if (request == SAVE_FILE_REQUEST && file != null) {
            writeTo(file);
        }
    }

    private void writeTo(Uri file) {
        try (OutputStream output = getContentResolver().openOutputStream(file)) {
            output.write(textToSave.getBytes(StandardCharsets.UTF_8));
            show("Patterns exported.");
        } catch (IOException | RuntimeException error) {
            show("Could not save the file.");
        }
    }

    private void show(String message) {
        Toast.makeText(this, message, Toast.LENGTH_LONG).show();
    }

    private final class FilePicker extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams parameters) {
            if (chosenFile != null) chosenFile.onReceiveValue(null);
            chosenFile = callback;
            // Any type, because many phones do not recognise .json files.
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            try {
                startActivityForResult(intent, OPEN_FILE_REQUEST);
                return true;
            } catch (ActivityNotFoundException noFileApp) {
                chosenFile = null;
                return false;
            }
        }
    }
}
