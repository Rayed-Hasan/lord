fn main() {
    // Embed the application manifest (common controls v6 + supportedOS) so the
    // Windows loader binds comctl32 v6 and TaskDialogIndirect resolves.
    // Without it the exe fails at load with 0xC0000139.
    if std::env::var("CARGO_CFG_WINDOWS").is_ok() {
        let _ = embed_resource::compile("lord-native-editor.rc", embed_resource::NONE);
    }
}
