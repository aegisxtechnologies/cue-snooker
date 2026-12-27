# Release builds shrink and obfuscate the app's own Java code (R8). The web part of the app (the club screens) is a bundled script in
# assets and is not touched. What must survive is whatever the web part reaches by name: Capacitor and its plugins, and anything
# marked as a JavaScript bridge method.

-keepattributes *Annotation*, Signature, InnerClasses, EnclosingMethod, SourceFile, LineNumberTable
-renamesourcefileattribute SourceFile

# Capacitor core and every plugin find each other by reflection and annotations.
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * { @com.getcapacitor.PluginMethod <methods>; }
-keepclassmembers class * { @com.getcapacitor.annotation.PermissionCallback <methods>; }
-keepclassmembers class * { @com.getcapacitor.annotation.ActivityCallback <methods>; }
-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }

# The on-device database plugin.
-keep class com.getcapacitor.community.database.sqlite.** { *; }

# The app's own entry point.
-keep class com.aegisx.cue.dev.** { *; }

# Annotation-only classes that libraries mention but do not ship (reported by R8 in missing_rules.txt).
-dontwarn com.google.errorprone.annotations.CanIgnoreReturnValue
-dontwarn com.google.errorprone.annotations.CheckReturnValue
-dontwarn com.google.errorprone.annotations.Immutable
-dontwarn com.google.errorprone.annotations.RestrictedApi
-dontwarn javax.annotation.Nullable
-dontwarn javax.annotation.concurrent.GuardedBy
