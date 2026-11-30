package uk.peterboroughweather.widget;

import static org.junit.Assert.*;
import static org.robolectric.util.ReflectionHelpers.ClassParameter.from;

import android.appwidget.AppWidgetManager;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.Intent;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.drawable.BitmapDrawable;
import android.os.Bundle;
import android.util.SizeF;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.RemoteViews;
import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.Arrays;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.util.ReflectionHelpers;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 31, qualifiers = "xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class WeatherWidgetRenderingTest {
    private final Context context = RuntimeEnvironment.getApplication();

    private Bundle pixelBounds() {
        Bundle options = new Bundle();
        // Pixel grid examples from Android's widget sizing documentation.
        options.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 349);
        options.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 117);
        options.putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 697);
        options.putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 220);
        return options;
    }

    private JSONObject forecast() throws Exception {
        long now = System.currentTimeMillis();
        return new JSONObject().put("generatedAt", now).put("expiresAt", now + 21600000L)
                .put("hours", new JSONArray().put(new JSONObject().put("start", now - 1000)
                        .put("end", now + 3599000).put("temperature", 12).put("condition", "Clear skies")
                        .put("icon", "sun").put("isDay", 1).put("windMph", 7)))
                .put("days", new JSONArray().put(new JSONObject().put("date", WeatherData.localDate(now))
                        .put("high", 14).put("low", 6).put("gustMph", 18).put("rainMm", 0)));
    }

    private RemoteViews pick(RemoteViews views, SizeF size) {
        // Exercise Android's real launcher selection, including the size map, in Robolectric.
        return ReflectionHelpers.callInstanceMethod(views, "getRemoteViewsToApply",
                from(Context.class, context), from(SizeF.class, size));
    }

    private void checkRendering(RemoteViews views, SizeF bitmapSize, SizeF frame, String name) throws Exception {
        View root = views.apply(context, new FrameLayout(context));
        int width = Math.round(frame.getWidth() * context.getResources().getDisplayMetrics().density);
        int height = Math.round(frame.getHeight() * context.getResources().getDisplayMetrics().density);
        root.measure(View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY));
        root.layout(0, 0, width, height);
        ImageView artwork = root.findViewById(R.id.artwork);
        assertEquals(ImageView.ScaleType.FIT_CENTER, artwork.getScaleType());
        Bitmap source = ((BitmapDrawable) artwork.getDrawable()).getBitmap();
        assertEquals(bitmapSize.getWidth() / bitmapSize.getHeight(),
                (float) source.getWidth() / source.getHeight(), .01f);
        float[] matrix = new float[9];
        artwork.getImageMatrix().getValues(matrix);
        assertEquals("Artwork must scale equally in both directions", matrix[Matrix.MSCALE_X], matrix[Matrix.MSCALE_Y], .00001f);
        assertTrue(artwork.getContentDescription().toString().contains("12 degrees Celsius"));
        assertTrue(root.findViewById(R.id.refresh).hasOnClickListeners());

        Bitmap rendered = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
        root.draw(new Canvas(rendered));
        // A rendered circular sun must remain circular, even when a launcher changes aspect ratio.
        int left = width, right = -1, top = height, bottom = -1;
        int sun = Color.rgb(244, 213, 143);
        for (int y = 0; y < height; y++) for (int x = 0; x < width; x++) {
            if (rendered.getPixel(x, y) == sun) {
                left = Math.min(left, x); right = Math.max(right, x);
                top = Math.min(top, y); bottom = Math.max(bottom, y);
            }
        }
        assertTrue("Rendered sun must be visible", right > left && bottom > top);
        assertEquals("Rendered sun must not be squashed", right - left, bottom - top, 2);
        File directory = new File("build/reports/widget-previews");
        assertTrue(directory.isDirectory() || directory.mkdirs());
        try (FileOutputStream output = new FileOutputStream(new File(directory, name + ".png"))) {
            assertTrue(rendered.compress(Bitmap.CompressFormat.PNG, 100, output));
        }
    }

    @Test public void refreshBroadcastRequestsAnExpeditedCheck() {
        new WeatherWidget().onReceive(context, new Intent(WeatherWidget.REFRESH));
        JobInfo job = context.getSystemService(JobScheduler.class).getPendingJob(WidgetJobService.MANUAL);
        assertNotNull(job);
        assertTrue(job.isExpedited());
        assertEquals("Checking Peterborough forecast…", org.robolectric.shadows.ShadowToast.getTextOfLatestToast());
    }

    @Test @Config(sdk = 30)
    public void refreshBroadcastOnOlderAndroidRequestsAnImmediateDeadline() {
        new WeatherWidget().onReceive(context, new Intent(WeatherWidget.REFRESH));
        JobInfo job = context.getSystemService(JobScheduler.class).getPendingJob(WidgetJobService.MANUAL);
        assertNotNull(job);
        assertEquals(0L, job.getMaxExecutionDelayMillis());
    }

    @Test public void pixelUsesEachExactSizeInsteadOfCombiningMinimumBounds() throws Exception {
        Bundle options = pixelBounds();
        SizeF portrait = new SizeF(349, 220), landscape = new SizeF(697, 117);
        options.putParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES,
                new ArrayList<>(Arrays.asList(portrait, landscape)));
        RemoteViews views = WeatherWidget.createViews(context, forecast(), options);
        checkRendering(pick(views, portrait), portrait, portrait, "pixel-portrait");
        checkRendering(pick(views, landscape), landscape, landscape, "pixel-landscape");
    }

    @Test public void resizingSupportsCompactWideAndFractionalLauncherSizes() throws Exception {
        for (SizeF size : Arrays.asList(new SizeF(150, 180), new SizeF(320, 160), new SizeF(341.5f, 207.25f))) {
            Bundle options = pixelBounds();
            options.putParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES,
                    new ArrayList<>(Arrays.asList(size)));
            RemoteViews views = WeatherWidget.createViews(context, forecast(), options);
            checkRendering(pick(views, size), size, size, "resize-" + size.getWidth());
        }
    }

    @Test public void unexpectedLauncherFrameStillPreservesArtworkProportions() throws Exception {
        SizeF source = new SizeF(349, 220), frame = new SizeF(349, 145);
        Bundle options = pixelBounds();
        options.putParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES,
                new ArrayList<>(Arrays.asList(source)));
        checkRendering(pick(WeatherWidget.createViews(context, forecast(), options), source), source, frame, "unexpected-launcher-frame");
    }

    @Test @Config(sdk = 30, qualifiers = "port-xhdpi")
    public void olderAndroidPairsPortraitWidthWithPortraitHeight() throws Exception {
        SizeF portrait = new SizeF(349, 220);
        checkRendering(WeatherWidget.createViews(context, forecast(), pixelBounds()), portrait, portrait, "legacy-portrait");
    }

    @Test @Config(sdk = 30, qualifiers = "land-xhdpi")
    public void olderAndroidPairsLandscapeWidthWithLandscapeHeight() throws Exception {
        SizeF landscape = new SizeF(697, 117);
        checkRendering(WeatherWidget.createViews(context, forecast(), pixelBounds()), landscape, landscape, "legacy-landscape");
    }

    @Test public void missingOrInvalidLauncherSizesFallBackSafely() throws Exception {
        for (ArrayList<SizeF> sizes : Arrays.asList(new ArrayList<SizeF>(),
                new ArrayList<>(Arrays.asList(null, new SizeF(0, 0))))) {
            Bundle options = pixelBounds();
            options.putParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES, sizes);
            SizeF portrait = new SizeF(349, 220);
            checkRendering(WeatherWidget.createViews(context, forecast(), options), portrait, portrait, "fallback");
        }
    }
}
