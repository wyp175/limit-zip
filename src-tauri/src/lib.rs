mod archive_engine;

use archive_engine::{
    compress_files_native, compute_file_hashes_native, extract_archive_native,
    inspect_archive_native, resolve_seven_zip_binary, test_integrity_native, CompressRequest,
    FileHashReport, IntegrityReport, ParsedArchiveListing,
};
use tauri::Manager;

#[tauri::command]
fn inspect_archive(
    app: tauri::AppHandle,
    archive_path: String,
    password: Option<String>,
) -> Result<ParsedArchiveListing, String> {
    let res_dir = app.path().resource_dir().ok();
    let bin = resolve_seven_zip_binary(res_dir.as_deref());
    inspect_archive_native(&bin, &archive_path, password.as_deref())
}

#[tauri::command]
fn compress_files(app: tauri::AppHandle, request: CompressRequest) -> Result<String, String> {
    let res_dir = app.path().resource_dir().ok();
    let bin = resolve_seven_zip_binary(res_dir.as_deref());
    compress_files_native(&bin, &request)
}

#[tauri::command]
fn extract_archive(
    app: tauri::AppHandle,
    archive_path: String,
    output_dir: String,
    selected_entries: Vec<String>,
    password: Option<String>,
) -> Result<String, String> {
    let res_dir = app.path().resource_dir().ok();
    let bin = resolve_seven_zip_binary(res_dir.as_deref());
    extract_archive_native(
        &bin,
        &archive_path,
        &output_dir,
        &selected_entries,
        password.as_deref(),
    )
}

#[tauri::command]
fn test_integrity(
    app: tauri::AppHandle,
    archive_path: String,
    password: Option<String>,
) -> Result<IntegrityReport, String> {
    let res_dir = app.path().resource_dir().ok();
    let bin = resolve_seven_zip_binary(res_dir.as_deref());
    test_integrity_native(&bin, &archive_path, password.as_deref())
}

#[tauri::command]
fn compute_file_hashes(file_path: String) -> Result<FileHashReport, String> {
    compute_file_hashes_native(&file_path)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            inspect_archive,
            compress_files,
            extract_archive,
            test_integrity,
            compute_file_hashes
        ])
        .run(tauri::generate_context!())
        .expect("启动 极压 7Z 桌面客户端失败");
}
