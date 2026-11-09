package com.bilingify.readest

// Keep the reader's custom MainActivity and R namespace. Tauri generates its
// JNI activity classes under the preview identifier supplied by the overlay.
// This bridge is compiled only when BUILDING_HUB_PREVIEW=1.
abstract class TauriActivity : com.geekdomain.buildinghub.reader.preview.TauriActivity()
