package uk.peterboroughweather.widget;

import android.app.PendingIntent;
import android.app.job.JobScheduler;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.widget.RemoteViews;
import androidx.core.os.BundleCompat;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;
import org.json.JSONObject;

public final class WeatherWidget extends AppWidgetProvider {
    static final String REFRESH = "uk.peterboroughweather.widget.REFRESH";
    @Override public void onUpdate(Context c, AppWidgetManager manager, int[] ids) { renderAll(c); WidgetJobService.schedule(c, true); }
    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle options) { renderAll(c); }
    @Override public void onEnabled(Context c) { WidgetJobService.schedule(c, true); }
    @Override public void onDisabled(Context c) { JobScheduler jobs = c.getSystemService(JobScheduler.class); jobs.cancel(100); jobs.cancel(101); jobs.cancel(WidgetJobService.MANUAL); }
    @Override public void onReceive(Context c, Intent intent) {
        super.onReceive(c, intent);
        if (REFRESH.equals(intent.getAction())) WidgetJobService.refreshNow(c);
        if (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) { renderAll(c); WidgetJobService.schedule(c, true); }
    }
    static void renderAll(Context c) {
        AppWidgetManager manager = AppWidgetManager.getInstance(c);
        JSONObject data = WeatherData.cached(c);
        for (int id : manager.getAppWidgetIds(new ComponentName(c, WeatherWidget.class))) {
            manager.updateAppWidget(id, createViews(c, data, manager.getAppWidgetOptions(id)));
        }
    }

    static RemoteViews createViews(Context c, JSONObject data, Bundle options) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ArrayList<SizeF> sizes = BundleCompat.getParcelableArrayList(options, AppWidgetManager.OPTION_APPWIDGET_SIZES, SizeF.class);
            Map<SizeF, RemoteViews> layouts = new LinkedHashMap<>();
            if (sizes != null) for (SizeF size : sizes) {
                if (size == null || !Float.isFinite(size.getWidth()) || !Float.isFinite(size.getHeight()) || size.getWidth() <= 0 || size.getHeight() <= 0) continue;
                if (!layouts.containsKey(size)) layouts.put(size, viewsForSize(c, data, size));
                // Android accepts at most 16 alternatives; phones normally supply two.
                if (layouts.size() == 16) break;
            }
            if (!layouts.isEmpty()) return new RemoteViews(layouts);
        }
        // These bounds describe different orientations, not a single min-width/min-height frame.
        int minWidth = positiveOption(options, AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 320);
        int minHeight = positiveOption(options, AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 160);
        int maxWidth = Math.max(minWidth, positiveOption(options, AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, minWidth));
        int maxHeight = Math.max(minHeight, positiveOption(options, AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, minHeight));
        return new RemoteViews(viewsForSize(c, data, new SizeF(maxWidth, minHeight)),
                viewsForSize(c, data, new SizeF(minWidth, maxHeight)));
    }

    private static int positiveOption(Bundle options, String key, int fallback) {
        int value = options.getInt(key, fallback);
        return value > 0 ? value : fallback;
    }

    private static RemoteViews viewsForSize(Context c, JSONObject data, SizeF size) {
        RemoteViews views = new RemoteViews(c.getPackageName(), R.layout.weather_widget);
        // Bound pixels before converting to integers, preserving even fractional launcher sizes.
        float scale = Math.min(2f, 960f / Math.max(size.getWidth(), size.getHeight()));
        views.setImageViewBitmap(R.id.artwork, WidgetPainter.draw(data,
                Math.max(1, Math.round(size.getWidth() * scale)), Math.max(1, Math.round(size.getHeight() * scale))));
        JSONObject hour = WeatherData.hour(data, System.currentTimeMillis());
        views.setContentDescription(R.id.artwork, hour == null ? "Peterborough forecast unavailable or overdue. Tap to open the weather app." : "Peterborough forecast: " + WeatherData.number(hour, "temperature", " degrees Celsius") + ", " + hour.optString("condition") + ", wind " + WeatherData.number(hour, "windMph", " miles per hour"));
        views.setOnClickPendingIntent(R.id.artwork, PendingIntent.getActivity(c, 0, new Intent(Intent.ACTION_VIEW, Uri.parse(WeatherData.HOME)), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        views.setOnClickPendingIntent(R.id.refresh, PendingIntent.getBroadcast(c, 1, new Intent(c, WeatherWidget.class).setAction(REFRESH), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        return views;
    }
}
