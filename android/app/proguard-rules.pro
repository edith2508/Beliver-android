# Keep BELIVER native classes, Capacitor bridge/plugins, and Cordova compatibility classes intact under R8 minification
-keep class com.beliver.studio.** { *; }
-keep class com.getcapacitor.** { *; }
-keep class org.apache.cordova.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
}
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-dontwarn com.getcapacitor.**
-dontwarn org.apache.cordova.**
