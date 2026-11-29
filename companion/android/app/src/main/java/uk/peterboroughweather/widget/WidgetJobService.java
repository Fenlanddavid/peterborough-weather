package uk.peterboroughweather.widget;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.io.ByteArrayOutputStream;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

public final class WidgetJobService extends JobService {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final ConcurrentHashMap<Integer, Future<?>> work = new ConcurrentHashMap<>();
    static void schedule(Context c, boolean immediate) {
        JobScheduler jobs = c.getSystemService(JobScheduler.class);
        ComponentName service = new ComponentName(c, WidgetJobService.class);
        if (AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, WeatherWidget.class)).length > 0 && jobs.getPendingJob(100) == null) jobs.schedule(new JobInfo.Builder(100, service).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).setPeriodic(1800000L).build());
        if (immediate) jobs.schedule(new JobInfo.Builder(101, service).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setMinimumLatency(1).build());
    }
    @Override public boolean onStartJob(JobParameters params) {
        Future<?> task = executor.submit(() -> {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(WeatherData.FEED).openConnection();
                connection.setConnectTimeout(8000); connection.setReadTimeout(10000); connection.setUseCaches(false);
                if (connection.getResponseCode() != 200) throw new Exception("Forecast unavailable");
                ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                try (java.io.InputStream input = connection.getInputStream()) {
                    byte[] buffer = new byte[4096]; int count;
                    while ((count = input.read(buffer)) >= 0) { if (Thread.currentThread().isInterrupted()) return; bytes.write(buffer, 0, count); if (bytes.size() > 128000) throw new Exception("Forecast too large"); }
                }
                String text = bytes.toString(StandardCharsets.UTF_8.name());
                WeatherData.validate(text);
                getSharedPreferences("forecast", 0).edit().putString("json", text).commit();
            } catch (Exception ignored) { /* Retain the last successful forecast with its original age. */ }
            finally {
                if (connection != null) connection.disconnect();
                WeatherWidget.renderAll(this);
                sendBroadcast(new Intent(WeatherData.UPDATED).setPackage(getPackageName()));
                if (!Thread.currentThread().isInterrupted()) jobFinished(params, false);
                work.remove(params.getJobId());
            }
        });
        work.put(params.getJobId(), task);
        return true;
    }
    @Override public boolean onStopJob(JobParameters params) { Future<?> task = work.remove(params.getJobId()); if (task != null) task.cancel(true); return true; }
    @Override public void onDestroy() { executor.shutdownNow(); super.onDestroy(); }
}
