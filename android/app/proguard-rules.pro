# Capacitor & Android ProGuard / R8 Rules

-keep class com.getcapacitor.** { *; }
-keep class com.capacitorjs.plugins.** { *; }
-keep interface com.getcapacitor.** { *; }

-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,SourceFile,LineNumberTable

-keepclassmembers class * {
    @com.getcapacitor.annotation.CapacitorPlugin <methods>;
    @com.getcapacitor.PluginMethod <methods>;
}

-keepclassmembers class * extends com.getcapacitor.Plugin {
    public <init>(...);
}

-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
