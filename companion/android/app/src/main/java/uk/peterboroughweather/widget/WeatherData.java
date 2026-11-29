package uk.peterboroughweather.widget;

import android.content.Context;
import org.json.JSONArray;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

final class WeatherData {
    static final String HOME = "https://fenlanddavid.github.io/peterborough-weather/";
    static final String FEED = HOME + "data/forecast/widget.json";
    static final String UPDATED = "uk.peterboroughweather.widget.DATA_UPDATED";
    static JSONObject validate(String text) throws Exception {
        if (text.length() > 128000) throw new Exception("Forecast is too large");
        JSONObject p = new JSONObject(text);
        if (p.getInt("schema") != 1 || !"Europe/London".equals(p.getString("timezone")) || !"Peterborough".equals(p.getJSONObject("location").getString("name")) || p.getLong("expiresAt") - p.getLong("generatedAt") != 21600000L) throw new Exception("Incompatible forecast");
        JSONArray hours = p.getJSONArray("hours"), days = p.getJSONArray("days");
        if (hours.length() > 48 || days.length() > 7 || p.getLong("generatedAt") > System.currentTimeMillis() + 300000L) throw new Exception("Invalid forecast dates");
        for (int i = 0; i < hours.length(); i++) {
            JSONObject h = hours.getJSONObject(i);
            if (h.getLong("end") - h.getLong("start") != 3600000L || !h.isNull("temperature") && !Double.isFinite(h.getDouble("temperature"))) throw new Exception("Invalid hour");
        }
        return p;
    }
    static JSONObject cached(Context c) {
        try { return validate(c.getSharedPreferences("forecast", 0).getString("json", "")); }
        catch (Exception ignored) { return null; }
    }
    static JSONObject hour(JSONObject p, long now) {
        if (p == null || now > p.optLong("expiresAt") || p.optLong("generatedAt") > now + 300000L) return null;
        JSONArray hours = p.optJSONArray("hours");
        if (hours != null) for (int i = 0; i < hours.length(); i++) {
            JSONObject h = hours.optJSONObject(i);
            if (h != null && h.optLong("start") <= now && h.optLong("end") > now) return h;
        }
        return null;
    }
    static String localDate(long now) { return format(now, "yyyy-MM-dd"); }
    static String format(long time, String pattern) {
        SimpleDateFormat f = new SimpleDateFormat(pattern, Locale.UK);
        f.setTimeZone(TimeZone.getTimeZone("Europe/London"));
        return f.format(new Date(time));
    }
    static JSONObject day(JSONObject p, long now) {
        JSONArray days = p == null ? null : p.optJSONArray("days");
        if (days != null) for (int i = 0; i < days.length(); i++) {
            JSONObject d = days.optJSONObject(i);
            if (d != null && localDate(now).equals(d.optString("date"))) return d;
        }
        return null;
    }
    static String number(JSONObject p, String key, String suffix) {
        return p == null || p.isNull(key) || !Double.isFinite(p.optDouble(key)) ? "—" : Math.round(p.optDouble(key)) + suffix;
    }
    static String rain(JSONObject day) {
        if (day == null || day.isNull("rainMm")) return "—";
        double value = day.optDouble("rainMm", Double.NaN);
        return !Double.isFinite(value) ? "—" : value > 0 && value < .1 ? "<0.1 mm" : String.format(Locale.UK, "%.1f mm", value);
    }
}
