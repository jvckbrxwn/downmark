//! Reading, writing and listing Markdown files.
//!
//! The editor works on LF-only text without a BOM. A file's original line
//! endings and BOM are remembered on read and restored on write, so saving an
//! untouched Windows file reproduces it byte for byte.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

pub const TEXT_EXTENSIONS: &[&str] = &["md", "markdown", "mdown", "mkd", "mdx", "txt"];
const BOM: &str = "\u{feff}";
const SKIPPED_DIRS: &[&str] = &["node_modules", "target", "dist", "build", "vendor", "Pods"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Eol {
    Lf,
    Crlf,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileData {
    pub path: String,
    pub content: String,
    pub eol: Eol,
    pub bom: bool,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
}

pub fn is_text_file(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| TEXT_EXTENSIONS.iter().any(|a| a.eq_ignore_ascii_case(e)))
        .unwrap_or(false)
}

/// Bytes → (LF text without BOM, original EOL, had BOM).
pub fn decode(bytes: Vec<u8>, path: &str) -> Result<(String, Eol, bool), String> {
    let text = String::from_utf8(bytes).map_err(|_| {
        format!("{path} is not UTF-8 text. Re-save it as UTF-8 and open it again.")
    })?;
    let (text, bom) = match text.strip_prefix(BOM) {
        Some(rest) => (rest.to_string(), true),
        None => (text, false),
    };
    if text.contains("\r\n") {
        Ok((text.replace("\r\n", "\n"), Eol::Crlf, bom))
    } else {
        Ok((text, Eol::Lf, bom))
    }
}

/// LF text → bytes with the requested EOL and BOM.
pub fn encode(content: &str, eol: Eol, bom: bool) -> Vec<u8> {
    let normalized = content.replace("\r\n", "\n");
    let body = match eol {
        Eol::Lf => normalized,
        Eol::Crlf => normalized.replace('\n', "\r\n"),
    };
    let mut out = Vec::with_capacity(body.len() + 3);
    if bom {
        out.extend_from_slice(BOM.as_bytes());
    }
    out.extend_from_slice(body.as_bytes());
    out
}

pub fn read_file(path: &str) -> Result<FileData, String> {
    let p = Path::new(path);
    if !is_text_file(p) {
        return Err(format!("Not a Markdown or text file: {path}"));
    }
    let bytes = fs::read(p).map_err(|e| match e.kind() {
        std::io::ErrorKind::NotFound => format!("File not found: {path}"),
        std::io::ErrorKind::PermissionDenied => format!("No permission to read {path}"),
        _ => format!("Could not read {path}: {e}"),
    })?;
    let (content, eol, bom) = decode(bytes, path)?;
    Ok(FileData {
        path: path.to_string(),
        content,
        eol,
        bom,
    })
}

pub fn write_file(path: &str, content: &str, eol: Eol, bom: bool) -> Result<(), String> {
    let p = Path::new(path);
    if !is_text_file(p) {
        return Err(format!(
            "Save as .md, .markdown, .mdown, .mkd, .mdx or .txt: {path}"
        ));
    }
    if p.is_dir() {
        return Err(format!("{path} is a folder"));
    }
    fs::write(p, encode(content, eol, bom)).map_err(|e| format!("Could not save {path}: {e}"))
}

/// One level of a folder: subfolders and Markdown files, folders first, each
/// group sorted case-insensitively. Hidden entries and build folders skipped.
pub fn list_dir(path: &str) -> Result<Vec<Entry>, String> {
    let rd = fs::read_dir(path).map_err(|e| format!("Could not open folder {path}: {e}"))?;
    let mut out: Vec<Entry> = rd
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') {
                return None;
            }
            let p: PathBuf = entry.path();
            let is_dir = p.is_dir();
            if is_dir && SKIPPED_DIRS.contains(&name.as_str()) {
                return None;
            }
            if !is_dir && !is_text_file(&p) {
                return None;
            }
            Some(Entry {
                name,
                path: p.to_string_lossy().into_owned(),
                is_dir,
            })
        })
        .collect();
    out.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crlf_and_bom_round_trip_byte_for_byte() {
        let original = b"\xEF\xBB\xBF# Title\r\n\r\nBody\r\n".to_vec();
        let (text, eol, bom) = decode(original.clone(), "x.md").unwrap();
        assert_eq!(text, "# Title\n\nBody\n");
        assert_eq!(eol, Eol::Crlf);
        assert!(bom);
        assert_eq!(encode(&text, eol, bom), original);
    }

    #[test]
    fn lf_without_bom_is_untouched() {
        let original = b"a\nb\n".to_vec();
        let (text, eol, bom) = decode(original.clone(), "x.md").unwrap();
        assert_eq!((eol, bom), (Eol::Lf, false));
        assert_eq!(encode(&text, eol, bom), original);
    }

    #[test]
    fn non_utf8_is_a_readable_error() {
        let err = decode(vec![0xff, 0xfe, 0x00], "bad.md").unwrap_err();
        assert!(err.contains("not UTF-8"), "{err}");
    }

    #[test]
    fn refuses_non_text_extensions() {
        assert!(read_file("/etc/passwd").is_err());
        assert!(write_file("/tmp/x.exe", "x", Eol::Lf, false).is_err());
    }

    #[test]
    fn write_then_read() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("note.md");
        let p = p.to_str().unwrap();
        write_file(p, "hi\nthere\n", Eol::Crlf, false).unwrap();
        assert_eq!(fs::read(p).unwrap(), b"hi\r\nthere\r\n");
        let data = read_file(p).unwrap();
        assert_eq!(data.content, "hi\nthere\n");
        assert_eq!(data.eol, Eol::Crlf);
    }

    #[test]
    fn list_dir_filters_and_sorts() {
        let dir = tempfile::tempdir().unwrap();
        let d = dir.path();
        for f in ["b.md", "A.markdown", "image.png", ".hidden.md", "notes.txt"] {
            fs::write(d.join(f), "x").unwrap();
        }
        for sub in ["zeta", "Alpha", "node_modules", ".git"] {
            fs::create_dir(d.join(sub)).unwrap();
        }
        let names: Vec<(String, bool)> = list_dir(d.to_str().unwrap())
            .unwrap()
            .into_iter()
            .map(|e| (e.name, e.is_dir))
            .collect();
        assert_eq!(
            names,
            vec![
                ("Alpha".into(), true),
                ("zeta".into(), true),
                ("A.markdown".into(), false),
                ("b.md".into(), false),
                ("notes.txt".into(), false),
            ]
        );
    }
}
