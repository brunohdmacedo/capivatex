//! Acesso de baixo nível ao projeto para o Git (isomorphic-git) e a sincronização.
//! Enxerga `.git`, nunca `.capivatex`; tudo continua preso à raiz registrada.
use crate::error::{AppError, AppResult};
use crate::fsops::{body, header};
use crate::project::{atomic_write, canonical, join_relative, prepare_write, Roots};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use tauri::State;

/// Pasta interna do CapivaTeX: fora do alcance do Git e da sincronização.
const INTERNAL_DIR: &str = ".capivatex";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RawStat {
    kind: &'static str,
    size: u64,
    mtime_ms: f64,
}

/// Resolve `rel` ("" = raiz) dentro da raiz, sem seguir links para fora dela.
fn resolve(root: &Path, rel: &str) -> AppResult<PathBuf> {
    if rel.is_empty() {
        return Ok(root.to_path_buf());
    }
    // `\` também separa no Windows e o NTFS ignora maiúsculas; ":" abriria fluxos alternativos.
    let reserved = |part: &str| {
        part.eq_ignore_ascii_case(INTERNAL_DIR)
            || part.contains(':')
            || part.ends_with('.') && part != "."
    };
    if rel.split(['/', '\\']).any(reserved) {
        return Err(AppError::PathNotAllowed(rel.to_string()));
    }
    let path = join_relative(root, rel)?;
    // A pasta pai precisa existir dentro da raiz; o próprio item pode não existir ainda.
    if let Some(parent) = path.parent().filter(|p| p.exists()) {
        if !canonical(parent)?.starts_with(root) {
            return Err(AppError::PathNotAllowed(rel.to_string()));
        }
    }
    if let Ok(meta) = std::fs::symlink_metadata(&path) {
        if meta.file_type().is_symlink() {
            return Err(AppError::PathNotAllowed(rel.to_string()));
        }
    }
    Ok(path)
}

fn not_found(rel: &str) -> AppError {
    AppError::Other(format!("ENOENT: {rel}"))
}

pub fn stat_at(root: &Path, rel: &str) -> AppResult<Option<RawStat>> {
    let path = resolve(root, rel)?;
    let Ok(meta) = std::fs::symlink_metadata(&path) else {
        return Ok(None);
    };
    let mtime_ms = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs_f64() * 1000.0)
        .unwrap_or(0.0);
    Ok(Some(RawStat {
        kind: if meta.is_dir() { "dir" } else { "file" },
        size: meta.len(),
        mtime_ms,
    }))
}

pub fn readdir_at(root: &Path, rel: &str) -> AppResult<Vec<String>> {
    let path = resolve(root, rel)?;
    if !path.is_dir() {
        return Err(not_found(rel));
    }
    let mut names: Vec<String> = std::fs::read_dir(&path)?
        .filter_map(|e| e.ok())
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .filter(|name| !(rel.is_empty() && name == INTERNAL_DIR))
        .filter(|name| !name.ends_with(".capivatex-tmp"))
        .collect();
    names.sort();
    Ok(names)
}

pub fn remove_at(root: &Path, rel: &str) -> AppResult<()> {
    if rel.is_empty() {
        return Err(AppError::PathNotAllowed(rel.to_string()));
    }
    let path = resolve(root, rel)?;
    let meta = std::fs::symlink_metadata(&path).map_err(|_| not_found(rel))?;
    if meta.is_dir() {
        // Só pasta vazia, como `rmdir`: o Git apaga arquivo por arquivo.
        std::fs::remove_dir(&path)?;
    } else {
        std::fs::remove_file(&path)?;
    }
    Ok(())
}

#[tauri::command(async)]
pub fn raw_stat(roots: State<'_, Roots>, root: String, rel: String) -> AppResult<Option<RawStat>> {
    stat_at(&roots.check_root(&root)?, &rel)
}

#[tauri::command(async)]
pub fn raw_readdir(roots: State<'_, Roots>, root: String, rel: String) -> AppResult<Vec<String>> {
    readdir_at(&roots.check_root(&root)?, &rel)
}

#[tauri::command(async)]
pub fn raw_read(
    roots: State<'_, Roots>,
    root: String,
    rel: String,
) -> AppResult<tauri::ipc::Response> {
    let root = roots.check_root(&root)?;
    let path = resolve(&root, &rel)?;
    let bytes = std::fs::read(&path).map_err(|_| not_found(&rel))?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
pub async fn raw_write(roots: State<'_, Roots>, request: tauri::ipc::Request<'_>) -> AppResult<()> {
    let root = roots.check_root(&header(&request, "x-root")?)?;
    let rel = header(&request, "x-path")?;
    let bytes = body(&request)?;
    tokio::task::spawn_blocking(move || {
        resolve(&root, &rel)?;
        let (parent, path) = prepare_write(&root, &rel)?;
        atomic_write(&parent, &path, &bytes)
    })
    .await
    .map_err(|e| AppError::Other(e.to_string()))?
}

#[tauri::command(async)]
pub fn raw_mkdir(roots: State<'_, Roots>, root: String, rel: String) -> AppResult<()> {
    let root = roots.check_root(&root)?;
    let path = resolve(&root, &rel)?;
    // Cria a pasta pai pelo mesmo caminho seguro das gravações.
    prepare_write(&root, &format!("{rel}/.probe"))?;
    if !path.is_dir() {
        std::fs::create_dir(&path)?;
    }
    Ok(())
}

#[tauri::command(async)]
pub fn raw_remove(roots: State<'_, Roots>, root: String, rel: String) -> AppResult<()> {
    remove_at(&roots.check_root(&root)?, &rel)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root() -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "capivatex-rawfs-{}-{}",
            std::process::id(),
            UNIX_EPOCH.elapsed().unwrap().as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        canonical(&dir).unwrap()
    }

    #[test]
    fn sees_git_but_never_the_internal_folder() {
        let root = temp_root();
        std::fs::create_dir_all(root.join(".git/objects")).unwrap();
        std::fs::create_dir_all(root.join(".capivatex/build")).unwrap();
        std::fs::write(root.join("main.tex"), "x").unwrap();
        assert_eq!(readdir_at(&root, "").unwrap(), vec![".git", "main.tex"]);
        assert_eq!(stat_at(&root, ".git").unwrap().unwrap().kind, "dir");
        assert!(stat_at(&root, ".capivatex/build").is_err());
        assert!(stat_at(&root, "../x").is_err());
        assert!(stat_at(&root, ".CapivaTeX/build").is_err());
        assert!(stat_at(&root, "a\\.capivatex\\x").is_err());
        assert!(stat_at(&root, "main.tex:stream").is_err());
        assert!(stat_at(&root, "nada.tex").unwrap().is_none());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn remove_deletes_files_and_only_empty_folders() {
        let root = temp_root();
        std::fs::create_dir_all(root.join("a")).unwrap();
        std::fs::write(root.join("a/f.tex"), "x").unwrap();
        assert!(remove_at(&root, "a").is_err());
        remove_at(&root, "a/f.tex").unwrap();
        remove_at(&root, "a").unwrap();
        assert!(!root.join("a").exists());
        assert!(remove_at(&root, "").is_err());
        std::fs::remove_dir_all(root).unwrap();
    }
}
