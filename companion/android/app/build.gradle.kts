plugins { id("com.android.application") }
android {
    namespace = "uk.peterboroughweather.widget"
    compileSdk = 35
    defaultConfig {
        applicationId = "uk.peterboroughweather.widget"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
    }
    val signingPath = providers.environmentVariable("WEATHER_WIDGET_KEYSTORE").orNull
    if (signingPath != null) signingConfigs {
        create("widgetRelease") {
            storeFile = file(signingPath)
            storePassword = providers.environmentVariable("WEATHER_WIDGET_PASSWORD").get()
            keyAlias = "weather-widget"
            keyPassword = providers.environmentVariable("WEATHER_WIDGET_PASSWORD").get()
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            if (signingPath != null) signingConfig = signingConfigs.getByName("widgetRelease")
        }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}
dependencies { implementation("androidx.core:core:1.15.0") }
