package io.github.fairylights;

import android.content.res.AssetManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Map;

/**
 * Serves the dashboard's files from inside the app, under an https address that Android
 * reserves for this. Web pages need https for features such as script modules.
 */
final class DashboardFiles extends WebViewClient {
    private static final String HOST = "appassets.androidplatform.net";
    static final String HOME = "https://" + HOST + "/index.html";

    private static final Map<String, String> TYPES = Map.of(
            "html", "text/html",
            "css", "text/css",
            "js", "text/javascript",
            "svg", "image/svg+xml",
            "png", "image/png",
            "woff2", "font/woff2",
            "webmanifest", "application/manifest+json");

    private final AssetManager assets;

    DashboardFiles(AssetManager assets) {
        this.assets = assets;
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        String path = request.getUrl().getPath();
        if (!HOST.equals(request.getUrl().getHost()) || path == null) return notFound();
        String type = TYPES.get(path.substring(path.lastIndexOf('.') + 1));
        try {
            return new WebResourceResponse(type, "utf-8", assets.open(path.substring(1)));
        } catch (IOException missing) {
            return notFound();
        }
    }

    /** Never leave the dashboard, so nothing else can reach the Bluetooth bridge. */
    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        return !HOST.equals(request.getUrl().getHost());
    }

    private static WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", Map.of(),
                new ByteArrayInputStream(new byte[0]));
    }
}
