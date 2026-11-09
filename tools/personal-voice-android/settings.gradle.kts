pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement { repositories { google(); mavenCentral() } }
rootProject.name = "personal-voice-android-verification"
include(":tauri-android", ":native-tts")
project(":tauri-android").projectDir=file("../../packages/tauri/crates/tauri/mobile/android")
project(":native-tts").projectDir=file("../../apps/readest-app/src-tauri/plugins/tauri-plugin-native-tts/android")
