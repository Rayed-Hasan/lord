mod native_editor;
mod native_extensions;
mod native_workspace;

fn main() {
    if let Err(error) = native_editor::run() {
        eprintln!("LORD Native Editor: {error}");
        std::process::exit(1);
    }
}
