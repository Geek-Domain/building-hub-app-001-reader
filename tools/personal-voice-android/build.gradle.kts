plugins {
  id("com.android.library") version "8.11.1" apply false
  id("org.jetbrains.kotlin.android") version "2.1.21" apply false
}

subprojects {
  plugins.withId("com.android.library") {
    extensions.configure<com.android.build.gradle.LibraryExtension> {
      buildToolsVersion = "36.0.0"
    }
  }
}
