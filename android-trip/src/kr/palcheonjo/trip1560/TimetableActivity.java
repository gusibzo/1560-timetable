package kr.palcheonjo.trip1560;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.*;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import org.json.JSONException;
import org.json.JSONObject;

public final class TimetableActivity extends Activity {
  static final String SITE = "https://gusibzo.github.io/1560-timetable/";
  private WebView page;
  private boolean requesting;
  private boolean bundled;
  private final SharedPreferences.OnSharedPreferenceChangeListener changed =
      (prefs, key) -> refresh();

  private boolean timetableUrl(String url) {
    if (url == null) return false;
    Uri uri = Uri.parse(url);
    return "https".equals(uri.getScheme()) && "gusibzo.github.io".equals(uri.getAuthority())
        && ("/1560-timetable/".equals(uri.getEncodedPath())
            || "/1560-timetable/index.html".equals(uri.getEncodedPath()));
  }

  @Override public void onCreate(Bundle saved) {
    super.onCreate(saved);
    page = new WebView(this);
    setContentView(page);
    page.setOnApplyWindowInsetsListener((view, insets) -> {
      view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
          insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
      return insets;
    });
    WebSettings settings = page.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    settings.setUserAgentString(settings.getUserAgentString() + " TripTimetable1560/1");
    page.setWebViewClient(new WebViewClient() {
      @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
        if (request.isForMainFrame() && timetableUrl(request.getUrl().toString())) loadBundled();
      }
      @Override public void onPageFinished(WebView view, String url) {
        if (timetableUrl(url)) refresh();
        if (timetableUrl(url) && !bundled) {
          page.evaluateJavascript("!!document.getElementById('tripTimer')?.hasAttribute('data-native-arrival')",
              supported -> { if (!"true".equals(supported) && timetableUrl(page.getUrl())) loadBundled(); });
        }
      }
      @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
        if (!req.isForMainFrame()) return false;
        Uri url = req.getUrl();
        if ("https".equals(url.getScheme()) && "gusibzo.github.io".equals(url.getAuthority())
            && url.getPath().startsWith("/1560-timetable/")) return false;
        if ("https".equals(url.getScheme()) || "http".equals(url.getScheme())) {
          startActivity(new Intent(Intent.ACTION_VIEW, url));
        }
        return true;
      }
    });
    page.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onJsPrompt(WebView view, String url, String message, String arg, JsPromptResult reply) {
        if (!"1560.trip".equals(message) || !timetableUrl(url) || !timetableUrl(view.getUrl())) {
          return super.onJsPrompt(view, url, message, arg, reply);
        }
        try {
          reply.confirm(command(new JSONObject(arg)));
        } catch (JSONException | RuntimeException error) {
          reply.confirm("unavailable");
        }
        return true;
      }
      @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
        Uri uri = Uri.parse(origin);
        boolean trusted = "https".equals(uri.getScheme()) && "gusibzo.github.io".equals(uri.getAuthority());
        cb.invoke(origin, trusted && fineLocation(), false);
      }
    });
    if (saved == null || page.restoreState(saved) == null) page.loadUrl(SITE);
  }

  private void loadBundled() {
    if (bundled) return;
    bundled = true;
    try (InputStream stream = getAssets().open("timetable.html")) {
      ByteArrayOutputStream bytes = new ByteArrayOutputStream();
      byte[] chunk = new byte[16384];
      int count;
      while ((count = stream.read(chunk)) != -1) bytes.write(chunk, 0, count);
      page.loadDataWithBaseURL(SITE, bytes.toString("UTF-8"), "text/html", "UTF-8", SITE);
    } catch (IOException error) {
      android.widget.Toast.makeText(this, "시간표를 열 수 없습니다.", android.widget.Toast.LENGTH_LONG).show();
    }
  }

  private boolean fineLocation() {
    return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
  }

  private String command(JSONObject cmd) throws JSONException {
    String action = cmd.getString("action");
    SharedPreferences active = TripService.state(this);
    if ("state".equals(action)) {
      SharedPreferences done = TripService.result(this);
      return new JSONObject().put("active", active.getBoolean("timetable", false) && !active.getBoolean("gps-error", false) ? active.getLong("at", 0) : 0)
          .put("start", done.getBoolean("timetable", false) ? done.getLong("start", 0) : 0).put("arrival", done.getLong("arrival", 0))
          .put("place", done.getString("place", "")).toString();
    }
    long at = cmd.getLong("at");
    if ("stop".equals(action)) {
      if (active.getLong("at", 0) == at && active.getBoolean("timetable", false)) {
        TripService.cancelDeparture(this);
        active.edit().clear().commit();
        stopService(new Intent(this, TripService.class));
      }
      return "ok";
    }
    if (!"start".equals(action)) return "unavailable";
    if (!fineLocation()) {
      if (!requesting) {
        requesting = true;
        requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION}, 1);
      }
      return "permission";
    }
    if (active.getLong("at", 0) != at || !active.getBoolean("timetable", false) || active.getBoolean("gps-error", false)) {
      TripService.reserve(this, at, cmd.optBoolean("left"), true, "");
    }
    if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
        != PackageManager.PERMISSION_GRANTED && !getPreferences(MODE_PRIVATE).getBoolean("asked-notices", false)) {
      getPreferences(MODE_PRIVATE).edit().putBoolean("asked-notices", true).apply();
      page.post(() -> requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 2));
    }
    return "ok";
  }

  private void refresh() {
    page.post(() -> {
      if (timetableUrl(page.getUrl())) page.evaluateJavascript(
          "window.dispatchEvent(new Event('trip-native-change'))", null);
    });
  }

  @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
    super.onRequestPermissionsResult(request, permissions, results);
    requesting = false;
    if (request == 1 && fineLocation() && timetableUrl(page.getUrl())) page.evaluateJavascript(
        "window.dispatchEvent(new Event('trip-location-granted'))", null);
  }

  @Override protected void onResume() {
    super.onResume();
    page.onResume();
    TripService.state(this).registerOnSharedPreferenceChangeListener(changed);
    TripService.result(this).registerOnSharedPreferenceChangeListener(changed);
    refresh();
  }

  @Override protected void onPause() {
    TripService.state(this).unregisterOnSharedPreferenceChangeListener(changed);
    TripService.result(this).unregisterOnSharedPreferenceChangeListener(changed);
    page.onPause();
    super.onPause();
  }

  @Override protected void onSaveInstanceState(Bundle state) {
    page.saveState(state);
    super.onSaveInstanceState(state);
  }

  @Override public void onBackPressed() {
    if (page.canGoBack()) page.goBack(); else super.onBackPressed();
  }
}
