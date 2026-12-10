# Capacitor & Custom Plugin Keep Rules
-keep class com.getcapacitor.** { *; }
-keep class com.rajelectrical.app.** { *; }
-keepattributes *Annotation*,SourceFile,LineNumberTable
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
    @android.webkit.JavascriptInterface <methods>;
}
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-dontwarn com.getcapacitor.**
