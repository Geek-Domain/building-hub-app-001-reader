plugins { kotlin("jvm") version "1.9.24" }
repositories { mavenCentral() }
kotlin { jvmToolchain(17) }
val pluginSource = "../../apps/readest-app/src-tauri/plugins/tauri-plugin-native-tts/android/src"
sourceSets {
  main { java.setSrcDirs(emptyList<String>()) }
}
kotlin.sourceSets {
  main { kotlin.srcDir("$pluginSource/main/java"); kotlin.include("PersonalVoiceCore.kt", "PocketModelPin.kt", "PocketSynthesis.kt") }
  test { kotlin.srcDir("$pluginSource/test/java"); kotlin.include("PersonalVoiceCoreTest.kt") }
}
dependencies {
  // Signature-only Android API for the published Kotlin JNI wrapper in this JVM harness.
  implementation("com.google.android:android:4.1.1.4")
  implementation(files("../../.runtime/personal-voice/sherpa-android-classes.jar"))
  implementation("org.apache.commons:commons-compress:1.28.0")
  testImplementation("junit:junit:4.13.2")
}
tasks.test {
  jvmArgs("-Djava.library.path=" + project.file("../../.runtime/personal-voice/linux").absolutePath)
  testLogging { events("passed", "failed", "skipped"); showStandardStreams = true }
}
