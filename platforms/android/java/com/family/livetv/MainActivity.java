package com.family.livetv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;

public class MainActivity extends Activity {
  // Keys Android would swallow (Back, CH+/-, FF/rewind, Menu, colours). platform.js maps 1000 + code.
  private static final int[] FORWARD = {4, 166, 167, 90, 89, 185, 82, 183, 184, 186};

  private WebView webView;

  @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN
        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);

    webView = new WebView(this);
    webView.setBackgroundColor(Color.BLACK);
    webView.setWebChromeClient(new WebChromeClient() { // needed for <video>
      // Without this, the WebView draws a big play sign on gray wherever the <video> has no picture,
      // and the <video> is behind every screen. An empty bitmap is transparent; null means the play sign.
      @Override
      public Bitmap getDefaultVideoPoster() {
        return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
      }
    });
    WebSettings s = webView.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    // The app is drawn at 1920x1080 (its viewport meta); scale that to whatever screen this is.
    s.setUseWideViewPort(true);
    s.setLoadWithOverviewMode(true);
    s.setSupportZoom(false);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccessFromFileURLs(true);
    s.setAllowUniversalAccessFromFileURLs(true);
    s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
    webView.addJavascriptInterface(new Object() {
      @JavascriptInterface
      public void exit() {
        runOnUiThread(MainActivity.this::finish);
      }
    }, "LiveTV");
    setContentView(webView);
    webView.loadUrl("file:///android_asset/index.html");
  }

  @Override
  public boolean dispatchKeyEvent(KeyEvent e) {
    int code = e.getKeyCode();
    for (int c : FORWARD) {
      if (c != code) continue;
      if (e.getAction() == KeyEvent.ACTION_DOWN) {
        // KeyboardEvent ignores keyCode in its constructor, so define it on the event.
        int k = 1000 + code;
        webView.evaluateJavascript("(function(){var e=new Event('keydown',{bubbles:true,cancelable:true});"
            + "Object.defineProperty(e,'keyCode',{value:" + k + "});"
            + "Object.defineProperty(e,'which',{value:" + k + "});"
            + "Object.defineProperty(e,'repeat',{value:" + (e.getRepeatCount() > 0) + "});"
            + "document.dispatchEvent(e);})()", null);
      }
      return true;
    }
    return super.dispatchKeyEvent(e);
  }

  @Override
  protected void onPause() {
    super.onPause();
    webView.onPause();
  }

  @Override
  protected void onResume() {
    super.onResume();
    webView.onResume();
  }
}
