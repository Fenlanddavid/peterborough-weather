package uk.peterboroughweather.widget;

import android.app.PendingIntent;
import android.app.job.JobScheduler;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.widget.RemoteViews;
import org.json.JSONObject;

public final class WeatherWidget extends AppWidgetProvider {
    static final String REFRESH = "uk.peterboroughweather.widget.REFRESH";
    @Override public void onUpdate(Context c, AppWidgetManager manager, int[] ids) { renderAll(c); WidgetJobService.schedule(c, true); }
    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle options) { renderAll(c); }
    @Override public void onEnabled(Context c) { WidgetJobService.schedule(c, true); }
    @Override public void onDisabled(Context c) { JobScheduler jobs = c.getSystemService(JobScheduler.class); jobs.cancel(100); jobs.cancel(101); }
    @Override public void onReceive(Context c, Intent intent) {
        super.onReceive(c, intent);
        if (REFRESH.equals(intent.getAction()) || Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) { renderAll(c); WidgetJobService.schedule(c, true); }
    }
    static void renderAll(Context c) {
        AppWidgetManager manager = AppWidgetManager.getInstance(c);
        JSONObject data = WeatherData.cached(c);
        for (int id : manager.getAppWidgetIds(new ComponentName(c, WeatherWidget.class))) {
            Bundle options = manager.getAppWidgetOptions(id);
            int w = Math.max(130, options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 320));
            int h = Math.max(120, options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 160));
            RemoteViews views = new RemoteViews(c.getPackageName(), R.layout.weather_widget);
            views.setImageViewBitmap(R.id.artwork, WidgetPainter.draw(data, w * 2, h * 2));
            JSONObject hour = WeatherData.hour(data, System.currentTimeMillis());
            views.setContentDescription(R.id.artwork, hour == null ? "Peterborough forecast unavailable or overdue. Tap to open the weather app." : "Peterborough forecast: " + WeatherData.number(hour, "temperature", " degrees Celsius") + ", " + hour.optString("condition") + ", wind " + WeatherData.number(hour, "windMph", " miles per hour"));
            views.setOnClickPendingIntent(R.id.artwork, PendingIntent.getActivity(c, 0, new Intent(Intent.ACTION_VIEW, Uri.parse(WeatherData.HOME)), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
            views.setOnClickPendingIntent(R.id.refresh, PendingIntent.getBroadcast(c, 1, new Intent(c, WeatherWidget.class).setAction(REFRESH), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
            manager.updateAppWidget(id, views);
        }
    }
}
