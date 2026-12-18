//! Instalação opcional do TinyTeX (TeX Live enxuto, releases do GitHub rstudio/tinytex-releases).
//! Dá pdfLaTeX, XeLaTeX e LuaLaTeX nativos a quem não tem MiKTeX/TeX Live. O arquivo baixado só
//! é usado se o SHA-256 bater com o valor fixado aqui.
use crate::error::{AppError, AppResult};
use crate::proc::command;
use futures_util::StreamExt;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::ffi::OsString;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::RwLock;
use tauri::{AppHandle, Emitter, Manager};

const VERSION: &str = "v2026.12.04";
const RELEASE_BASE: &str = "https://github.com/rstudio/tinytex-releases/releases/download";
const INSTALL_DIR: &str = "tinytex";
/// Pacotes que o LuaLaTeX precisa e que o TinyTeX pode não trazer.
const LUA_PACKAGES: [&str; 5] = ["luatex", "luatexbase", "luaotfload", "lualibs", "luacode"];

static ROOT: RwLock<Option<PathBuf>> = RwLock::new(None);
static BUSY: AtomicBool = AtomicBool::new(false);

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Asset {
    pub name: String,
    pub sha256: &'static str,
    pub size_mb: u32,
    pub windows_sfx: bool,
}

impl Asset {
    pub fn url(&self) -> String {
        format!("{RELEASE_BASE}/{VERSION}/{}", self.name)
    }
}

/// Arquivo do TinyTeX para o sistema (nenhum se não houver versão para ele).
pub fn asset_for(os: &str, arch: &str) -> Option<Asset> {
    let (suffix, sha256, size_mb, windows_sfx) = match (os, arch) {
        ("windows", _) => (
            "windows",
            "4637f6112755e605ff26c2144e64b3e2642148d9d294838e493ab812c047811b",
            172,
            true,
        ),
        ("macos", _) => (
            "darwin",
            "c6b2be2473875aca88d46377b02747ec894e74622179c47c5211841be5be6e73",
            210,
            false,
        ),
        ("linux", "x86_64") => (
            "linux-x86_64",
            "4623bb08cc7f7e591005d057f926d88b037bc8693222eb577140122a5a6058ea",
            152,
            false,
        ),
        ("linux", "aarch64") => (
            "linux-arm64",
            "7e86d7474410d6f412d2ad22484b422916eac71443c295bda30a176009fdb4e9",
            157,
            false,
        ),
        _ => return None,
    };
    let ext = if windows_sfx { "exe" } else { "tar.xz" };
    Some(Asset {
        name: format!("TinyTeX-{suffix}-{VERSION}.{ext}"),
        sha256,
        size_mb,
        windows_sfx,
    })
}

/// Guarda a pasta de dados do app, onde o TinyTeX é instalado.
pub fn init(app: &AppHandle) {
    if let Ok(dir) = app.path().app_local_data_dir() {
        if let Ok(mut root) = ROOT.write() {
            *root = Some(dir);
        }
    }
}

fn install_dir() -> Option<PathBuf> {
    ROOT.read().ok()?.as_ref().map(|r| r.join(INSTALL_DIR))
}

/// Pasta `bin/<plataforma>` do TinyTeX dentro de `install` (a árvore se chama `TinyTeX` ou
/// `.TinyTeX`, e a subpasta muda com o sistema).
pub fn find_bin_dir(install: &Path) -> Option<PathBuf> {
    for tree in ["TinyTeX", ".TinyTeX"] {
        let Ok(entries) = std::fs::read_dir(install.join(tree).join("bin")) else {
            continue;
        };
        for entry in entries.flatten() {
            let dir = entry.path();
            let has_engine = ["pdflatex", "xelatex", "lualatex"].iter().any(|bin| {
                dir.join(format!("{bin}{}", std::env::consts::EXE_SUFFIX))
                    .is_file()
            });
            if dir.is_dir() && has_engine {
                return Some(dir);
            }
        }
    }
    None
}

pub fn bin_dir() -> Option<PathBuf> {
    find_bin_dir(&install_dir()?)
}

/// Como `which::which`, mas também procura no TinyTeX instalado pelo app (o TeX do sistema vence).
pub fn which(name: &str) -> Option<PathBuf> {
    if let Ok(path) = which::which(name) {
        return Some(path);
    }
    which::which_in(name, Some(bin_dir()?), ".").ok()
}

/// PATH com a pasta do TinyTeX no fim, para os motores acharem bibtex, kpsewhich etc.
pub fn path_with_bin() -> Option<OsString> {
    let bin = bin_dir()?;
    let current = std::env::var_os("PATH").unwrap_or_default();
    let mut dirs: Vec<PathBuf> = std::env::split_paths(&current).collect();
    if !dirs.contains(&bin) {
        dirs.push(bin);
    }
    std::env::join_paths(dirs).ok()
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct TinytexStatus {
    pub supported: bool,
    pub installed: bool,
    pub size_mb: u32,
    pub version: &'static str,
}

#[derive(Serialize, Clone, Debug)]
struct Progress {
    stage: &'static str,
    percent: Option<u8>,
}

fn emit(app: &AppHandle, stage: &'static str, percent: Option<u8>) {
    let _ = app.emit("tinytex://progress", Progress { stage, percent });
}

#[tauri::command]
pub fn tinytex_status() -> TinytexStatus {
    let asset = asset_for(std::env::consts::OS, std::env::consts::ARCH);
    TinytexStatus {
        supported: asset.is_some(),
        installed: bin_dir().is_some(),
        size_mb: asset.map(|a| a.size_mb).unwrap_or(0),
        version: VERSION,
    }
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

async fn download(app: &AppHandle, asset: &Asset, dest: &Path) -> AppResult<()> {
    let fail = |e: reqwest::Error| AppError::Other(format!("Falha no download do TinyTeX: {e}"));
    let response = reqwest::get(asset.url())
        .await
        .and_then(|r| r.error_for_status())
        .map_err(fail)?;
    let total = response.content_length();
    let mut stream = response.bytes_stream();
    let mut file = std::fs::File::create(dest)?;
    let mut hasher = Sha256::new();
    let (mut received, mut last): (u64, u8) = (0, 255);
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(fail)?;
        hasher.update(&chunk);
        file.write_all(&chunk)?;
        received += chunk.len() as u64;
        if let Some(total) = total.filter(|t| *t > 0) {
            let percent = (received * 100 / total).min(100) as u8;
            if percent != last {
                last = percent;
                emit(app, "download", Some(percent));
            }
        }
    }
    file.flush()?;
    let digest = hex(&hasher.finalize());
    if digest != asset.sha256 {
        let _ = std::fs::remove_file(dest);
        return Err(AppError::Other(
            "O arquivo baixado não confere com a assinatura (SHA-256) esperada; instalação cancelada."
                .into(),
        ));
    }
    Ok(())
}

async fn extract(archive: &Path, dir: &Path, asset: &Asset) -> AppResult<()> {
    let output = if asset.windows_sfx {
        // Auto-extraível 7-Zip: -y aceita tudo, -o define a pasta de destino.
        command(archive)
            .arg("-y")
            .arg(format!("-o{}", dir.display()))
            .output()
            .await?
    } else {
        command("tar")
            .arg("-xJf")
            .arg(archive)
            .arg("-C")
            .arg(dir)
            .output()
            .await?
    };
    if output.status.success() {
        return Ok(());
    }
    let text = String::from_utf8_lossy(&output.stderr);
    Err(AppError::Other(format!(
        "Não foi possível extrair o TinyTeX (no Linux é preciso ter o xz instalado): {}",
        text.trim()
    )))
}

/// Instala o que o LuaLaTeX precisa, se o TinyTeX não trouxe. Falha sem erro: o log do
/// compilador mostra o que faltar.
async fn ensure_lualatex() {
    if which("lualatex").is_some() {
        return;
    }
    if let Some(tlmgr) = which("tlmgr") {
        let _ = command(tlmgr)
            .arg("install")
            .args(LUA_PACKAGES)
            .output()
            .await;
    }
}

#[tauri::command]
pub async fn tinytex_install(app: AppHandle) -> AppResult<()> {
    let asset = asset_for(std::env::consts::OS, std::env::consts::ARCH)
        .ok_or_else(|| AppError::Other("Não há TinyTeX para este sistema.".into()))?;
    let dir =
        install_dir().ok_or_else(|| AppError::Other("Pasta de dados indisponível.".into()))?;
    if BUSY.swap(true, Ordering::SeqCst) {
        return Err(AppError::Other("A instalação já está em andamento.".into()));
    }
    let result = install(&app, &asset, &dir).await;
    BUSY.store(false, Ordering::SeqCst);
    result
}

async fn install(app: &AppHandle, asset: &Asset, dir: &Path) -> AppResult<()> {
    if bin_dir().is_some() {
        return Ok(());
    }
    // Recomeça limpo se uma tentativa anterior ficou pela metade.
    let _ = std::fs::remove_dir_all(dir);
    std::fs::create_dir_all(dir)?;
    let archive = dir.join(&asset.name);
    let run = async {
        download(app, asset, &archive).await?;
        emit(app, "extract", None);
        extract(&archive, dir, asset).await?;
        let _ = std::fs::remove_file(&archive);
        emit(app, "packages", None);
        ensure_lualatex().await;
        if bin_dir().is_none() {
            return Err(AppError::Other(
                "A instalação terminou, mas os motores não foram encontrados.".into(),
            ));
        }
        Ok(())
    };
    let result = run.await;
    if result.is_err() {
        let _ = std::fs::remove_dir_all(dir);
    } else {
        emit(app, "done", Some(100));
    }
    result
}

#[tauri::command]
pub fn tinytex_remove() -> AppResult<()> {
    if BUSY.load(Ordering::SeqCst) {
        return Err(AppError::Other("A instalação está em andamento.".into()));
    }
    if let Some(dir) = install_dir() {
        if dir.is_dir() {
            std::fs::remove_dir_all(dir)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_the_asset_for_each_system() {
        let win = asset_for("windows", "x86_64").unwrap();
        assert!(win.windows_sfx && win.name.ends_with("-windows-v2026.12.04.exe"));
        assert!(asset_for("macos", "aarch64")
            .unwrap()
            .name
            .contains("darwin"));
        assert!(asset_for("linux", "aarch64")
            .unwrap()
            .name
            .contains("linux-arm64"));
        assert!(asset_for("linux", "x86_64")
            .unwrap()
            .name
            .contains("linux-x86_64"));
        assert!(asset_for("freebsd", "x86_64").is_none());
        assert!(asset_for("android", "aarch64").is_none());
    }

    #[test]
    fn urls_point_at_the_pinned_release() {
        let url = asset_for("linux", "x86_64").unwrap().url();
        assert!(url.starts_with(
            "https://github.com/rstudio/tinytex-releases/releases/download/v2026.12.04/"
        ));
    }

    #[test]
    fn hashes_look_like_sha256() {
        for (os, arch) in [
            ("windows", "x86_64"),
            ("macos", "aarch64"),
            ("linux", "x86_64"),
            ("linux", "aarch64"),
        ] {
            let h = asset_for(os, arch).unwrap().sha256;
            assert_eq!(h.len(), 64);
            assert!(h.chars().all(|c| c.is_ascii_hexdigit()));
        }
    }

    #[test]
    fn finds_the_bin_dir_in_either_tree_name() {
        for tree in ["TinyTeX", ".TinyTeX"] {
            let tmp = tempfile::tempdir().unwrap();
            let bin = tmp.path().join(tree).join("bin").join("plataforma");
            std::fs::create_dir_all(&bin).unwrap();
            assert!(find_bin_dir(tmp.path()).is_none());
            std::fs::write(
                bin.join(format!("lualatex{}", std::env::consts::EXE_SUFFIX)),
                b"",
            )
            .unwrap();
            assert_eq!(find_bin_dir(tmp.path()), Some(bin));
        }
    }

    #[test]
    fn hex_formats_bytes() {
        assert_eq!(hex(&[0x00, 0xab, 0x0f]), "00ab0f");
    }
}
