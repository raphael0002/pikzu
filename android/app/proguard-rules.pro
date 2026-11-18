# kotlinx.serialization: keep generated serializers for API models.
-keepattributes *Annotation*, InnerClasses
-keepclassmembers @kotlinx.serialization.Serializable class com.pikzu.** {
    *** Companion;
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class com.pikzu.**$$serializer { *; }
# Navigation routes are serializable objects/classes.
-keep @kotlinx.serialization.Serializable class com.pikzu.app.** { *; }
# Ktor / OkHttp optional platform classes.
-dontwarn org.slf4j.**
-dontwarn java.lang.management.**
