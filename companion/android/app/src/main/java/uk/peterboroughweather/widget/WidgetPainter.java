package uk.peterboroughweather.widget;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import org.json.JSONObject;

final class WidgetPainter {
    private final Canvas canvas;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private static final int WHITE = Color.rgb(244, 249, 252), MUTED = Color.rgb(175, 199, 215), MINT = Color.rgb(187, 220, 204);
    private WidgetPainter(Canvas c) { canvas = c; }
    static Bitmap draw(JSONObject data, int width, int height) {
        float ratio = Math.min(1f, 960f / Math.max(width, height));
        int w = Math.max(1, Math.round(width * ratio)), h = Math.max(1, Math.round(height * ratio));
        Bitmap bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bitmap);
        new WidgetPainter(c).render(data, w, h);
        return bitmap;
    }
    private void text(String value, float x, float y, float size, int color, boolean bold) {
        paint.setShader(null); paint.setStyle(Paint.Style.FILL); paint.setColor(color);
        paint.setTypeface(Typeface.create(bold ? "sans-serif-medium" : "sans-serif-light", Typeface.NORMAL)); paint.setTextSize(size);
        canvas.drawText(value, x, y, paint);
    }
    private void circle(float x, float y, float r, int color) { paint.setShader(null); paint.setColor(color); paint.setStyle(Paint.Style.FILL); canvas.drawCircle(x, y, r, paint); }
    private void line(float x1, float y1, float x2, float y2, int color, float width) { paint.setShader(null); paint.setStyle(Paint.Style.STROKE); paint.setColor(color); paint.setStrokeWidth(width); paint.setStrokeCap(Paint.Cap.ROUND); canvas.drawLine(x1, y1, x2, y2, paint); paint.setStyle(Paint.Style.FILL); }
    private void render(JSONObject data, int width, int height) {
        long now = System.currentTimeMillis();
        JSONObject hour = WeatherData.hour(data, now), day = WeatherData.day(data, now);
        boolean night = hour != null && hour.optInt("isDay", 1) == 0;
        boolean compact = (float)width / height < 1.55f;
        paint.setShader(new LinearGradient(0, 0, width, height, Color.parseColor(night ? "#292C52" : "#254762"), Color.parseColor("#0E1D2E"), Shader.TileMode.CLAMP));
        canvas.drawRoundRect(new RectF(0, 0, width, height), 30 * width / 360f, 30 * width / 360f, paint);
        paint.setShader(null); paint.setStyle(Paint.Style.STROKE); paint.setStrokeWidth(1); paint.setColor(Color.parseColor("#395469"));
        canvas.drawRoundRect(new RectF(.5f, .5f, width - .5f, height - .5f), 30 * width / 360f, 30 * width / 360f, paint); paint.setStyle(Paint.Style.FILL);
        float stageWidth = compact ? 180 : 360;
        float scale = Math.min(width / stageWidth, height / 180f);
        canvas.save(); canvas.translate((width - stageWidth * scale) / 2f, (height - 180 * scale) / 2f); canvas.scale(scale, scale);
        circle(stageWidth - 70, 69, compact ? 39 : 59, Color.parseColor(night ? "#102D3158" : "#123FF5CF"));
        if (night) for (int i = 0; i < 9; i++) circle(stageWidth - 105 + (i * 29 % 90), 26 + (i * 17 % 68), i % 3 == 0 ? 1.2f : .65f, Color.parseColor("#70D3E2F1"));
        text("PETERBOROUGH", 18, 24, compact ? 9 : 11, MINT, true);
        String age = data == null ? "SET UP YOUR WIDGET" : now > data.optLong("expiresAt") ? "FORECAST OVERDUE" : (now - data.optLong("generatedAt") > 7200000L ? "OLDER · " : "FORECAST · ") + WeatherData.format(data.optLong("generatedAt"), "HH:mm");
        if (!compact) text(age, 210, 24, 8, MUTED, false);
        text(hour == null ? "—" : WeatherData.number(hour, "temperature", "°"), 16, compact ? 84 : 100, compact ? 57 : 68, WHITE, false);
        String condition = hour == null ? "Open the weather app" : hour.optString("condition", "Forecast unavailable");
        if (condition.length() > (compact ? 23 : 31)) condition = condition.substring(0, compact ? 21 : 29) + "…";
        text(condition, 19, compact ? 108 : 121, compact ? 11 : 14, WHITE, false);
        drawIcon(hour == null ? "cloud" : hour.optString("icon", "cloud"), compact ? 132 : 282, compact ? 71 : 82, compact ? .65f : 1.05f, night);
        String highLow = "H " + WeatherData.number(day, "high", "°") + "   L " + WeatherData.number(day, "low", "°");
        if (compact) {
            text(highLow, 19, 128, 12, MUTED, false);
            line(18, 139, 162, 139, Color.parseColor("#304D6574"), 1);
            text(WeatherData.rain(day) + " rain", 19, 156, 10, MINT, false);
            text(WeatherData.number(hour, "windMph", " mph") + " wind", 98, 156, 10, MUTED, false);
            text(age, 19, 174, 7.5f, MUTED, false);
        } else {
            text(highLow, 137, 92, 13, MUTED, false);
            line(18, 138, 342, 138, Color.parseColor("#304D6574"), 1);
            metric("RAIN TODAY", WeatherData.rain(day), 19);
            metric("WIND NOW", WeatherData.number(hour, "windMph", " mph"), 133);
            metric("PEAK GUST", WeatherData.number(day, "gustMph", " mph"), 247);
        }
        canvas.restore();
    }
    private void metric(String label, String value, int x) { text(label, x, 153, 7.5f, MUTED, true); text(value, x, 172, 15, WHITE, false); }
    private void drawIcon(String icon, float x, float y, float scale, boolean night) {
        canvas.save(); canvas.translate(x, y); canvas.scale(scale, scale);
        boolean clear = icon.equals("sun") || icon.equals("moon");
        boolean wet = icon.contains("rain") || icon.contains("drizzle") || icon.equals("storm");
        if (clear || icon.contains("partly") || icon.equals("cloud-moon") || icon.equals("showers")) {
            if (night || icon.contains("night") || icon.equals("moon")) { circle(-6, -11, 22, Color.parseColor("#E7E6CE")); circle(3, -18, 21, Color.parseColor("#29334F")); }
            else { circle(-7, -12, 23, Color.parseColor("#F4D58F")); for (int i = 0; i < 8; i++) { double a = i * Math.PI / 4; line((float)Math.cos(a) * 29 - 7, (float)Math.sin(a) * 29 - 12, (float)Math.cos(a) * 33 - 7, (float)Math.sin(a) * 33 - 12, Color.parseColor("#B0F4D58F"), 2); } }
        }
        if (!clear) {
            circle(-19, 8, 16, Color.parseColor("#C4D8E7")); circle(1, -2, 22, Color.parseColor("#E1EDF5")); circle(25, 8, 15, Color.parseColor("#D1E3EF"));
            paint.setColor(Color.parseColor("#D8E8F2")); canvas.drawRoundRect(new RectF(-34, 5, 39, 24), 10, 10, paint);
            if (wet) for (int i = 0; i < 3; i++) line(-16 + i * 20, 33, -20 + i * 20, 43, Color.parseColor("#91CBE9"), 3);
            if (icon.contains("snow")) for (int i = 0; i < 3; i++) { float sx = -20 + i * 20; line(sx - 4, 36, sx + 4, 36, WHITE, 1.7f); line(sx, 32, sx, 40, WHITE, 1.7f); }
            if (icon.equals("fog")) { line(-31, 34, 31, 34, MUTED, 3); line(-23, 42, 24, 42, MUTED, 3); }
            if (icon.equals("storm")) { Path p = new Path(); p.moveTo(8, 22); p.lineTo(-3, 39); p.lineTo(7, 38); p.lineTo(0, 53); p.lineTo(21, 30); p.lineTo(11, 31); p.close(); paint.setColor(Color.parseColor("#F3CE78")); canvas.drawPath(p, paint); }
        }
        canvas.restore();
    }
}
