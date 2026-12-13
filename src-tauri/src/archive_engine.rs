use crc32fast::Hasher as Crc32Hasher;
use md5::{Digest as Md5Digest, Md5};
use serde::{Deserialize, Serialize};
use sha1::Sha1;
use sha2::Sha256;
use std::fs::File;
use std::io::{BufReader, Read};
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::time::Instant;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveEntry {
    pub path: String,
    pub name: String,
    pub parent_path: String,
    pub is_folder: bool,
    pub size: u64,
    pub packed_size: u64,
    pub modified: String,
    pub crc: String,
    pub method: String,
    pub encrypted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedArchiveListing {
    pub archive_type: String,
    pub physical_size: u64,
    pub method: String,
    pub solid: bool,
    pub headers_encrypted: bool,
    pub entries: Vec<ArchiveEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressRequest {
    pub input_paths: Vec<String>,
    pub output_path: String,
    pub format: String,   // "7z" | "zip" | "tar" | "tar.gz" | "tar.xz"
    pub method: String,   // "LZMA2" | "LZMA" | "PPMd" | "BZip2" | "Deflate"
    pub level: u8,        // 0..=9
    pub solid: bool,
    pub password: Option<String>,
    pub encrypt_headers: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IntegrityReport {
    pub ok: bool,
    pub duration_ms: u128,
    pub summary: String,
    pub raw_output: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileHashReport {
    pub target_name: String,
    pub size: u64,
    pub md5: String,
    pub sha1: String,
    pub sha256: String,
    pub crc32: String,
}

/// Validates that an archive entry path cannot escape the target extraction root (Zip-Slip guard).
/// Matches the TypeScript `isSafeRelativeEntryPath` contract for `rust-anything` behavioral parity.
pub fn is_safe_relative_entry_path(raw_path: &str) -> bool {
    if raw_path.is_empty() || raw_path.contains('\0') {
        return false;
    }
    let normalized = raw_path.replace('\\', "/");
    if normalized.starts_with('/') {
        return false;
    }
    if normalized.len() >= 2 && normalized.as_bytes()[1] == b':' {
        return false;
    }
    let path = Path::new(&normalized);
    let mut has_normal = false;
    for comp in path.components() {
        match comp {
            Component::Normal(_) => has_normal = true,
            Component::CurDir | Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return false;
            }
        }
    }
    has_normal
}

/// Parses `7z.exe l -slt` technical listing output (supports 7z, ZIP, RAR/RAR5, TAR, GZ, BZ2, XZ, ISO, CAB).
/// Mirrors `src/server/sevenZipParser.ts` so `rust-anything gate` can verify 1:1 behavioral equivalence.
pub fn parse_7z_technical_listing(stdout: &str) -> ParsedArchiveListing {
    let mut result = ParsedArchiveListing {
        archive_type: String::new(),
        physical_size: 0,
        method: String::new(),
        solid: false,
        headers_encrypted: false,
        entries: Vec::new(),
    };

    let marker = "----------";
    let (header_part, body_part) = match stdout.find(marker) {
        Some(idx) => (&stdout[..idx], &stdout[idx + marker.len()..]),
        None => (stdout, ""),
    };

    for raw_line in header_part.lines() {
        let line = raw_line.trim();
        if let Some(v) = line.strip_prefix("Type = ") {
            result.archive_type = v.trim().to_string();
        } else if let Some(v) = line.strip_prefix("Physical Size = ") {
            result.physical_size = v.trim().parse().unwrap_or(0);
        } else if let Some(v) = line.strip_prefix("Method = ") {
            result.method = v.trim().to_string();
        } else if let Some(v) = line.strip_prefix("Solid = ") {
            result.solid = v.trim() == "+";
        } else if let Some(v) = line.strip_prefix("Headers Encrypted = ") {
            result.headers_encrypted = v.trim() == "+";
        }
    }

    for block in body_part.split("\n\n") {
        let trimmed_block = block.trim();
        if trimmed_block.is_empty() {
            continue;
        }
        let mut raw_path = String::new();
        let mut folder_flag = false;
        let mut attr_folder = false;
        let mut size: u64 = 0;
        let mut packed_size: Option<u64> = None;
        let mut modified = String::new();
        let mut crc = String::new();
        let mut method = String::new();
        let mut encrypted = false;

        for line in trimmed_block.lines() {
            if let Some((k, v)) = line.split_once(" = ") {
                let key = k.trim();
                let val = v.trim();
                match key {
                    "Path" => raw_path = val.to_string(),
                    "Folder" => folder_flag = val == "+",
                    "Attributes" => attr_folder = val.to_ascii_uppercase().starts_with('D'),
                    "Size" => size = val.parse().unwrap_or(0),
                    "Packed Size" => {
                        if !val.is_empty() {
                            packed_size = val.parse().ok();
                        }
                    }
                    "Modified" => modified = val.to_string(),
                    "CRC" => crc = val.to_string(),
                    "Method" => method = val.to_string(),
                    "Encrypted" => encrypted = val == "+",
                    _ => {}
                }
            }
        }

        let norm = raw_path
            .replace('\\', "/")
            .trim_start_matches('/')
            .trim_end_matches('/')
            .to_string();

        if norm.is_empty() || !is_safe_relative_entry_path(&norm) {
            continue;
        }

        let is_folder = folder_flag || attr_folder;
        let (parent_path, name) = match norm.rsplit_once('/') {
            Some((p, n)) => (p.to_string(), n.to_string()),
            None => (String::new(), norm.clone()),
        };

        result.entries.push(ArchiveEntry {
            path: norm,
            name,
            parent_path,
            is_folder,
            size: if is_folder { 0 } else { size },
            packed_size: if is_folder { 0 } else { packed_size.unwrap_or(size) },
            modified,
            crc,
            method: if method.is_empty() {
                result.method.clone()
            } else {
                method
            },
            encrypted,
        });
    }

    result
}

/// Resolves bundled `7z.exe` (which paired with `7z.dll` extracts RAR4/RAR5, 7z, ZIP, ISO, CAB, WIM, TAR, GZ, BZ2, XZ).
pub fn resolve_seven_zip_binary(resource_dir: Option<&Path>) -> PathBuf {
    if let Some(dir) = resource_dir {
        let candidate = dir.join("binaries").join(if cfg!(windows) { "7z.exe" } else { "7zz" });
        if candidate.exists() {
            return candidate;
        }
    }
    PathBuf::from(if cfg!(windows) { "7z.exe" } else { "7z" })
}

pub fn inspect_archive_native(
    seven_zip_bin: &Path,
    archive_path: &str,
    password: Option<&str>,
) -> Result<ParsedArchiveListing, String> {
    let mut cmd = Command::new(seven_zip_bin);
    cmd.arg("l").arg("-slt");
    match password {
        Some(pwd) if !pwd.is_empty() => {
            cmd.arg(format!("-p{pwd}"));
        }
        _ => {
            cmd.arg("-p");
        }
    }
    cmd.arg("--").arg(archive_path);

    let output = cmd.output().map_err(|e| format!("无法启动 7-Zip 内核: {e}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("读取压缩包失败: {stderr}"));
    }
    Ok(parse_7z_technical_listing(&stdout))
}

pub fn compress_files_native(seven_zip_bin: &Path, req: &CompressRequest) -> Result<String, String> {
    if req.input_paths.is_empty() {
        return Err("请至少选择一个文件或文件夹".to_string());
    }
    let allowed_formats = ["7z", "zip", "tar", "gzip", "bzip2", "xz"];
    let fmt = req.format.as_str();
    if !allowed_formats.contains(&fmt) {
        return Err(format!("不支持的输出格式: {fmt}"));
    }
    let level = req.level.min(9);

    let mut cmd = Command::new(seven_zip_bin);
    cmd.arg("a")
        .arg(format!("-t{fmt}"))
        .arg(format!("-mx={level}"))
        .arg("-y");

    if fmt == "7z" {
        let allowed_methods = ["LZMA2", "LZMA", "PPMd", "BZip2"];
        if level > 0 && allowed_methods.contains(&req.method.as_str()) {
            cmd.arg(format!("-m0={}", req.method));
        }
        cmd.arg(if req.solid { "-ms=on" } else { "-ms=off" });
        if let Some(pwd) = &req.password {
            if !pwd.is_empty() {
                cmd.arg(format!("-p{pwd}"));
                if req.encrypt_headers {
                    cmd.arg("-mhe=on");
                }
            }
        }
    } else if fmt == "zip" {
        if let Some(pwd) = &req.password {
            if !pwd.is_empty() {
                cmd.arg(format!("-p{pwd}")).arg("-mem=AES256");
            }
        }
    }

    cmd.arg("--").arg(&req.output_path);
    for input in &req.input_paths {
        cmd.arg(input);
    }

    let output = cmd.output().map_err(|e| format!("压缩启动失败: {e}"))?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }
    Ok(req.output_path.clone())
}

pub fn extract_archive_native(
    seven_zip_bin: &Path,
    archive_path: &str,
    output_dir: &str,
    selected_entries: &[String],
    password: Option<&str>,
) -> Result<String, String> {
    let mut cmd = Command::new(seven_zip_bin);
    cmd.arg("x").arg("-y");
    match password {
        Some(pwd) if !pwd.is_empty() => {
            cmd.arg(format!("-p{pwd}"));
        }
        _ => {
            cmd.arg("-p");
        }
    }
    cmd.arg(format!("-o{output_dir}")).arg("--").arg(archive_path);
    for entry in selected_entries {
        if is_safe_relative_entry_path(entry) {
            cmd.arg(entry);
        }
    }

    let output = cmd.output().map_err(|e| format!("解压执行失败: {e}"))?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }
    Ok(output_dir.to_string())
}

pub fn test_integrity_native(
    seven_zip_bin: &Path,
    archive_path: &str,
    password: Option<&str>,
) -> Result<IntegrityReport, String> {
    let start = Instant::now();
    let mut cmd = Command::new(seven_zip_bin);
    cmd.arg("t").arg("-y");
    match password {
        Some(pwd) if !pwd.is_empty() => {
            cmd.arg(format!("-p{pwd}"));
        }
        _ => {
            cmd.arg("-p");
        }
    }
    cmd.arg("--").arg(archive_path);

    let output = cmd.output().map_err(|e| format!("校验失败: {e}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();
    let ok = output.status.success() && stdout.contains("Everything is Ok");
    Ok(IntegrityReport {
        ok,
        duration_ms: start.elapsed().as_millis(),
        summary: if ok {
            "完整性校验通过，压缩包完好无损。".to_string()
        } else {
            "校验未通过，请检查密码或文件完整性。".to_string()
        },
        raw_output: if ok { stdout } else { format!("{stdout}\n{stderr}") },
    })
}

/// Native Rust streaming hash computation (MD5 + SHA-1 + SHA-256 + CRC32) for multi-GB files.
pub fn compute_file_hashes_native(file_path: &str) -> Result<FileHashReport, String> {
    let path = Path::new(file_path);
    let file = File::open(path).map_err(|e| format!("无法打开文件: {e}"))?;
    let size = file.metadata().map(|m| m.len()).unwrap_or(0);
    let mut reader = BufReader::with_capacity(256 * 1024, file);

    let mut md5 = Md5::new();
    let mut sha1 = Sha1::new();
    let mut sha256 = Sha256::new();
    let mut crc = Crc32Hasher::new();

    let mut buf = [0u8; 65536];
    loop {
        let n = reader.read(&mut buf).map_err(|e| format!("读取失败: {e}"))?;
        if n == 0 {
            break;
        }
        let chunk = &buf[..n];
        md5.update(chunk);
        sha1.update(chunk);
        sha256.update(chunk);
        crc.update(chunk);
    }

    Ok(FileHashReport {
        target_name: path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| file_path.to_string()),
        size,
        md5: hex::encode(md5.finalize()),
        sha1: hex::encode(sha1.finalize()),
        sha256: hex::encode(sha256.finalize()),
        crc32: format!("{:08X}", crc.finalize()),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_zip_slip_traversal() {
        assert!(is_safe_relative_entry_path("images/photo.jpg"));
        assert!(!is_safe_relative_entry_path("../evil.exe"));
        assert!(!is_safe_relative_entry_path("/etc/passwd"));
        assert!(!is_safe_relative_entry_path("C:\\Windows\\system.ini"));
    }

    #[test]
    fn parses_7z_listing_with_parity() {
        let sample = "Type = 7z\nPhysical Size = 4096\nMethod = LZMA2:12\nSolid = +\n----------\nPath = docs/readme.md\nFolder = -\nSize = 1024\nPacked Size = 300\nCRC = A1B2C3D4\n";
        let parsed = parse_7z_technical_listing(sample);
        assert_eq!(parsed.archive_type, "7z");
        assert!(parsed.solid);
        assert_eq!(parsed.entries.len(), 1);
        assert_eq!(parsed.entries[0].name, "readme.md");
        assert_eq!(parsed.entries[0].size, 1024);
    }
}
