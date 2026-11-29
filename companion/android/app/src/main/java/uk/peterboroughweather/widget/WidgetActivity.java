package uk.peterboroughweather.widget;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

public final class WidgetActivity extends Activity {
    private ImageView preview;
    private final BroadcastReceiver receiver = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { updatePreview(); } };
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(14, 29, 46)); getWindow().setNavigationBarColor(Color.rgb(14, 29, 46));
        ScrollView scroll = new ScrollView(this); scroll.setBackgroundColor(Color.rgb(14, 29, 46));
        LinearLayout column = new LinearLayout(this); column.setOrientation(LinearLayout.VERTICAL); column.setPadding(dp(24), dp(36), dp(24), dp(30)); scroll.addView(column); setContentView(scroll);
        TextView title = new TextView(this); title.setText("Your weather,\nat a glance."); title.setTextColor(Color.WHITE); title.setTextSize(30); column.addView(title);
        TextView intro = new TextView(this); intro.setText("Peterborough Weather\nA quiet little forecast for your home screen."); intro.setTextColor(Color.rgb(177, 201, 217)); intro.setTextSize(16); intro.setPadding(0, dp(18), 0, dp(22)); column.addView(intro);
        preview = new ImageView(this); preview.setScaleType(ImageView.ScaleType.FIT_CENTER); preview.setContentDescription("Weather widget preview"); column.addView(preview, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(180))); updatePreview();
        addButton(column, "Add to home screen", () -> {
            AppWidgetManager manager = AppWidgetManager.getInstance(this);
            if (manager.isRequestPinAppWidgetSupported()) manager.requestPinAppWidget(new ComponentName(this, WeatherWidget.class), null, null);
            else Toast.makeText(this, "Long-press your home screen, choose Widgets, then Peterborough Weather.", Toast.LENGTH_LONG).show();
        });
        addButton(column, "Open full forecast", () -> startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(WeatherData.HOME))));
        addButton(column, "Refresh preview", () -> WidgetJobService.schedule(this, true));
        TextView help = new TextView(this); help.setText("Resize the widget for a compact or wide layout. Tap its forecast to open the full app, or its refresh icon to check for new data.\n\nForecasts refresh in the background when Android allows it. The widget keeps its last forecast offline and shows the original update time; overdue data is never presented as current.\n\nUses the published Peterborough forecast. No account, location permission or analytics."); help.setTextSize(14); help.setTextColor(Color.rgb(177, 201, 217)); help.setPadding(0, dp(22), 0, 0); column.addView(help);
        WidgetJobService.schedule(this, true);
    }
    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }
    private void addButton(LinearLayout column, String label, Runnable action) {
        Button b = new Button(this); b.setText(label); b.setAllCaps(false); b.setTextSize(16); b.setTextColor(Color.rgb(16, 37, 48)); b.setBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.rgb(187, 220, 204)));
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(54)); params.topMargin = dp(14); column.addView(b, params); b.setOnClickListener(v -> action.run());
    }
    private void updatePreview() { if (preview != null) preview.setImageBitmap(WidgetPainter.draw(WeatherData.cached(this), 720, 360)); }
    @Override public void onStart() { super.onStart(); if (Build.VERSION.SDK_INT >= 33) registerReceiver(receiver, new IntentFilter(WeatherData.UPDATED), Context.RECEIVER_NOT_EXPORTED); else registerReceiver(receiver, new IntentFilter(WeatherData.UPDATED)); }
    @Override public void onStop() { unregisterReceiver(receiver); super.onStop(); }
}
