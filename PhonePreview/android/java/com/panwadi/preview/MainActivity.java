package com.panwadi.preview;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Rect;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.DisplayCutout;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;
import java.util.Locale;

/**
 * Shows the packaged game page full screen. The page never reaches the internet:
 * every request it makes is answered from the files inside this app.
 */
public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/index.html";
    private static final String GOOGLE_MAPS = "https://www.google.com/maps/";
    private static final long CRASH_LOOP_MILLISECONDS = 60_000;

    private FrameLayout root;
    private WebView page;
    private boolean playing;
    private boolean resumed;
    /** Set once the phone has stopped the page. From then on it opens where the player was. */
    private boolean crashed;
    private long lastCrash = -CRASH_LOOP_MILLISECONDS;
    private Rect covered = new Rect();

    @Override
    protected void onCreate(Bundle savedState) {
        super.onCreate(savedState);
        // Before Android 9 the volume keys would change how loud the phone rings, as long as the game is silent.
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.dark));
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            readCutout(insets);
            return insets;
        });
        root.addOnLayoutChangeListener((view, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom) -> blockBackGesture());
        setContentView(root);
        hideSystemBars();
        open();
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        if (page != null) {
            page.onResume();
        } else {
            // Stopped in the background, or a message asked for something that may be done now.
            open();
        }
    }

    @Override
    protected void onPause() {
        resumed = false;
        if (page != null) {
            page.evaluateJavascript("window.pauseGame && pauseGame()", null);
            page.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        closePage();
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        // Dialogs and the notification shade bring the bars back.
        if (hasFocus) hideSystemBars();
    }

    /** The page pauses or resumes the game itself; in the main menu it lets the app close. */
    @Override
    public void onBackPressed() {
        if (page == null) {
            finish();
            return;
        }

        page.evaluateJavascript("window.goBack ? goBack() : false", handled -> {
            if (!"true".equals(handled)) finish();
        });
    }

    private void open() {
        root.removeAllViews();
        try {
            page = createPage();
        } catch (RuntimeException noWebView) {
            showMessage(R.string.no_webview);
            return;
        }

        root.addView(page, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        page.loadUrl(crashed ? HOME + "?recover" : HOME);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView createPage() {
        WebView view = new WebView(this);
        view.setBackgroundColor(getColor(R.color.dark));
        view.setOverScrollMode(View.OVER_SCROLL_NEVER);
        view.setVerticalScrollBarEnabled(false);
        view.setHorizontalScrollBarEnabled(false);
        // A thumb resting on the joystick must not count as a long press.
        view.setOnLongClickListener(pressed -> true);
        view.setHapticFeedbackEnabled(false);

        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportZoom(false);
        // Keeps the phone's font size setting from breaking the layout.
        settings.setTextZoom(100);
        // The game has a button for its sound. Without this the first sound after a restart would be lost.
        settings.setMediaPlaybackRequiresUserGesture(false);

        view.addJavascriptInterface(new Bridge(), "PanwadiApp");
        view.setWebViewClient(new PackagedFiles());
        return view;
    }

    private void closePage() {
        if (page == null) return;
        setPlaying(false);
        root.removeView(page);
        page.destroy();
        page = null;
    }

    private void showMessage(int text) {
        TextView message = new TextView(this);
        message.setText(text);
        message.setTextColor(Color.WHITE);
        message.setTextSize(18);
        message.setGravity(Gravity.CENTER);
        int margin = Math.round(48 * getResources().getDisplayMetrics().density);
        message.setPadding(margin, margin, margin, margin);
        root.removeAllViews();
        root.addView(message);
    }

    private void hideSystemBars() {
        // Needed on newer versions too: Android 11 still looks at these flags before it lets an app block the back gesture along the whole edge.
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        if (Build.VERSION.SDK_INT < 30) return;

        getWindow().setDecorFitsSystemWindows(false);
        WindowInsetsController bars = getWindow().getInsetsController();
        if (bars == null) return;
        bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsets.Type.systemBars());
    }

    /** The picture runs under the camera hole; the buttons must not. */
    private void readCutout(WindowInsets insets) {
        if (Build.VERSION.SDK_INT < 28) return;
        DisplayCutout cutout = insets.getDisplayCutout();
        covered = cutout == null ? new Rect()
                : new Rect(cutout.getSafeInsetLeft(), cutout.getSafeInsetTop(), cutout.getSafeInsetRight(), cutout.getSafeInsetBottom());
        sendCovered();
    }

    private void sendCovered() {
        if (page == null) return;
        float density = getResources().getDisplayMetrics().density;
        page.evaluateJavascript(String.format(Locale.ROOT, "window.setInsets && setInsets(%.1f, %.1f, %.1f, %.1f)",
                covered.left / density, covered.top / density, covered.right / density, covered.bottom / density), null);
    }

    private void setPlaying(boolean value) {
        playing = value;
        blockBackGesture();
        if (playing) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        } else {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }
    }

    /** While playing, a thumb that starts near the edge of the screen moves the character instead of going back. */
    private void blockBackGesture() {
        if (Build.VERSION.SDK_INT < 29) return;
        root.setSystemGestureExclusionRects(playing
                ? Collections.singletonList(new Rect(0, 0, root.getWidth(), root.getHeight()))
                : Collections.<Rect>emptyList());
    }

    /** Google Maps opens the link if it is installed, otherwise the browser does. */
    private void openMaps(String link) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(link)));
        } catch (ActivityNotFoundException nothingOpensLinks) {
            Toast.makeText(this, R.string.no_maps, Toast.LENGTH_LONG).show();
        }
    }

    /** What the page may ask the app to do. Called on a background thread. */
    private final class Bridge {
        @JavascriptInterface
        public void openMaps(String link) {
            if (link.startsWith(GOOGLE_MAPS)) runOnUiThread(() -> MainActivity.this.openMaps(link));
        }

        @JavascriptInterface
        public void quit() {
            runOnUiThread(MainActivity.this::finishAndRemoveTask);
        }

        @JavascriptInterface
        public void setPlaying(boolean playing) {
            runOnUiThread(() -> MainActivity.this.setPlaying(playing));
        }
    }

    private final class PackagedFiles extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri address = request.getUrl();
            if (HOST.equals(address.getHost()) && address.getPath() != null) {
                try {
                    return new WebResourceResponse(typeOf(address.getPath()), null, getAssets().open(address.getPath().substring(1)));
                } catch (IOException missing) {
                    // Answered below.
                }
            }

            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Collections.<String, String>emptyMap(), new ByteArrayInputStream(new byte[0]));
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !HOST.equals(request.getUrl().getHost());
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            sendCovered();
        }

        /** The phone stopped the page, usually to free memory. Without this the whole app would be closed. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            closePage();
            crashed = true;
            long now = SystemClock.elapsedRealtime();
            boolean again = now - lastCrash < CRASH_LOOP_MILLISECONDS;
            lastCrash = now;
            if (!resumed) return true; // Opened again in onResume.

            if (again) {
                showMessage(R.string.keeps_stopping);
            } else {
                open();
            }
            return true;
        }

        private String typeOf(String path) {
            switch (path.substring(path.lastIndexOf('.') + 1)) {
                case "html": return "text/html";
                case "js": return "text/javascript";
                case "json": return "application/json";
                case "txt": return "text/plain";
                case "jpg": return "image/jpeg";
                case "png": return "image/png";
                case "ogg": return "audio/ogg";
                default: return "application/octet-stream";
            }
        }
    }
}
