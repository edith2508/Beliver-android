# Keep kotlinx.serialization serializers & BELIVER domain models
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class com.beliver.studio.model.**$$serializer { *; }
-keepclassmembers class com.beliver.studio.model.** {
    *** Companion;
}
-keepclasseswithmembers class com.beliver.studio.model.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep class com.beliver.studio.data.** { *; }
