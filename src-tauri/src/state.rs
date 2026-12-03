//! App state persisted as one JSON file in the app config directory:
//! settings, open tabs, recent files, pinned folders. The frontend owns the
//! shape; Rust only stores it safely (write to a temp file, then rename).

use std::fs;
use std::path::Path;

use serde_json::Value;

pub const FILE_NAME: &str = "state.json";

pub fn load_from(path: &Path) -> Value {
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or(Value::Null)
}

pub fn save_to(path: &Path, value: &Value) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| format!("Could not create {}: {e}", dir.display()))?;
    }
    let json = serde_json::to_vec_pretty(value).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, json).map_err(|e| format!("Could not write state: {e}"))?;
    fs::rename(&tmp, path).map_err(|e| format!("Could not replace state: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn save_then_load_round_trips() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("sub").join(FILE_NAME);
        let v = json!({"tabs": [{"path": "/a.md", "mode": "split"}], "theme": "dark"});
        save_to(&p, &v).unwrap();
        assert_eq!(load_from(&p), v);
        assert!(!p.with_extension("json.tmp").exists());
    }

    #[test]
    fn missing_or_corrupt_file_loads_as_null() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join(FILE_NAME);
        assert_eq!(load_from(&p), Value::Null);
        fs::write(&p, "{not json").unwrap();
        assert_eq!(load_from(&p), Value::Null);
    }
}
