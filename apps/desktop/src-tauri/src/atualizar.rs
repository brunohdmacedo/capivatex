//! Atualização do aplicativo e abertura do BrUMaRe instalado.
//!
//! O app consulta o último Release do GitHub (uma requisição, sem enviar dados), avisa e, só com a
//! confirmação da pessoa, baixa o instalador do próprio sistema. O arquivo só é aberto se vier de
//! github.com/brunohdmacedo/capivatex/releases/download/ e o SHA-256 bater com o publicado no Release.
use crate::error::{AppError, AppResult};
use futures_util::StreamExt;
use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter};

const RELEASES_URL: &str = "https://api.github.com/repos/brunohdmacedo/capivatex/releases/latest";
const DOWNLOAD_PREFIX: &str = "https://github.com/brunohdmacedo/capivatex/releases/download/";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub version: String,
    pub page: String,
    pub notes: String,
    pub name: String,
    pub url: String,
    pub sha256: String,
    /// Dá para baixar e instalar daqui (senão o aviso leva à página de download).
    pub installable: bool,
    /// Atualização assinada (atualizador oficial do Tauri, com o latest.json do Release).
    pub signed: bool,
}

pub fn version_tuple(v: &str) -> Vec<u64> {
    v.trim_start_matches('v')
        .split(|c: char| !c.is_ascii_digit())
        .filter(|s| !s.is_empty())
        .take(4)
        .filter_map(|s| s.parse().ok())
        .collect()
}

pub fn is_newer(current: &str, latest: &str) -> bool {
    let (c, l) = (version_tuple(current), version_tuple(latest));
    !l.is_empty() && l > c
}

/// Instalador do sistema entre os arquivos do Release. Linux só atualiza sozinho o AppImage.
pub fn pick_asset<'a>(names: &'a [String], os: &str, arch: &str, appimage: bool) -> Option<&'a String> {
    let want: &dyn Fn(&str) -> bool = match (os, arch) {
        ("windows", _) => &|n| n.ends_with("_x64-setup.exe"),
        ("macos", "aarch64") => &|n| n.ends_with("_aarch64.dmg"),
        ("macos", _) => &|n| n.ends_with("_x64.dmg"),
        ("linux", _) if appimage => &|n| n.ends_with("_amd64.AppImage"),
        _ => return None,
    };
    names.iter().find(|n| want(n))
}

fn clean_sha(digest: &str) -> Option<String> {
    let h = digest.trim_start_matches("sha256:");
    (h.len() == 64 && h.bytes().all(|b| b.is_ascii_hexdigit())).then(|| h.to_ascii_lowercase())
}

/// Interpreta a resposta de /releases/latest. `None` se já está na última versão.
pub fn parse_release(rel: &Value, current: &str, os: &str, arch: &str, appimage: bool) -> Option<UpdateInfo> {
    let tag = rel.get("tag_name")?.as_str()?;
    if !is_newer(current, tag) {
        return None;
    }
    let assets = rel.get("assets").and_then(Value::as_array).cloned().unwrap_or_default();
    let names: Vec<String> = assets
        .iter()
        .filter_map(|a| a.get("name").and_then(Value::as_str).map(str::to_string))
        .collect();
    let picked = pick_asset(&names, os, arch, appimage);
    let asset = picked.and_then(|n| assets.iter().find(|a| a.get("name").and_then(Value::as_str) == Some(n)));
    let url = asset
        .and_then(|a| a.get("browser_download_url").and_then(Value::as_str))
        .unwrap_or("")
        .to_string();
    let sha = asset
        .and_then(|a| a.get("digest").and_then(Value::as_str))
        .and_then(clean_sha)
        .unwrap_or_default();
    let installable = url.starts_with(DOWNLOAD_PREFIX) && !sha.is_empty();
    Some(UpdateInfo {
        version: tag.trim_start_matches('v').to_string(),
        page: rel
            .get("html_url")
            .and_then(Value::as_str)
            .unwrap_or("https://github.com/brunohdmacedo/capivatex/releases/latest")
            .to_string(),
        notes: rel.get("body").and_then(Value::as_str).unwrap_or("").chars().take(600).collect(),
        name: picked.cloned().unwrap_or_default(),
        url: if installable { url } else { String::new() },
        sha256: sha,
        installable,
        signed: false,
    })
}

fn is_appimage() -> bool {
    cfg!(target_os = "linux") && std::env::var_os("APPIMAGE").is_some()
}

/// O atualizador oficial só vale no Windows, no macOS e no AppImage (no .deb/.rpm o aviso leva ao download).
#[cfg(desktop)]
fn signed_supported() -> bool {
    !cfg!(target_os = "linux") || is_appimage()
}

#[cfg(desktop)]
async fn signed_check(app: &AppHandle) -> Result<Option<UpdateInfo>, tauri_plugin_updater::Error> {
    use tauri_plugin_updater::UpdaterExt;
    Ok(app.updater()?.check().await?.map(|u| UpdateInfo {
        page: format!("https://github.com/brunohdmacedo/capivatex/releases/tag/v{}", u.version),
        version: u.version.clone(),
        notes: u.body.clone().unwrap_or_default().chars().take(600).collect(),
        name: String::new(),
        url: String::new(),
        sha256: String::new(),
        installable: true,
        signed: true,
    }))
}

/// Baixa e instala a atualização assinada; a assinatura é conferida com a chave pública do tauri.conf.json.
#[tauri::command]
pub async fn install_signed_update(app: AppHandle) -> AppResult<()> {
    #[cfg(desktop)]
    {
        use tauri_plugin_updater::UpdaterExt;
        let fail = |e: tauri_plugin_updater::Error| AppError::Other(format!("Falha na atualização: {e}"));
        let update = app
            .updater()
            .map_err(fail)?
            .check()
            .await
            .map_err(fail)?
            .ok_or_else(|| AppError::Other("Nenhuma atualização disponível.".into()))?;
        let (mut received, mut last): (u64, u8) = (0, 255);
        let handle = app.clone();
        update
            .download_and_install(
                move |chunk, total| {
                    received += chunk as u64;
                    if let Some(total) = total.filter(|t| *t > 0) {
                        let percent = (received * 100 / total).min(100) as u8;
                        if percent != last {
                            last = percent;
                            let _ = handle.emit("update-progress", percent);
                        }
                    }
                },
                || {},
            )
            .await
            .map_err(fail)?;
        // No Windows o instalador já fecha o app; nos outros, reabre na versão nova.
        app.restart()
    }
    #[cfg(not(desktop))]
    {
        let _ = app;
        Err(AppError::Other("Neste sistema a atualização é manual.".into()))
    }
}

#[tauri::command]
pub async fn check_update(app: AppHandle) -> AppResult<Option<UpdateInfo>> {
    // Releases assinados trazem o latest.json; enquanto não existir (ou sem rede), cai no caminho antigo.
    #[cfg(desktop)]
    if signed_supported() {
        if let Ok(found) = signed_check(&app).await {
            return Ok(found);
        }
    }
    legacy_check(&app).await
}

async fn legacy_check(app: &AppHandle) -> AppResult<Option<UpdateInfo>> {
    let client = reqwest::Client::builder()
        .user_agent("CapivaTeX")
        .timeout(std::time::Duration::from_secs(8))
        .build()
        .map_err(|e| AppError::Other(e.to_string()))?;
    let fail = |e: reqwest::Error| AppError::Other(format!("Não consegui consultar as atualizações: {e}"));
    let body = client
        .get(RELEASES_URL)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(fail)?
        .text()
        .await
        .map_err(fail)?;
    let rel: Value = serde_json::from_str(&body).map_err(|e| AppError::Other(e.to_string()))?;
    Ok(parse_release(
        &rel,
        &app.package_info().version.to_string(),
        std::env::consts::OS,
        std::env::consts::ARCH,
        is_appimage(),
    ))
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Valida o pedido vindo da interface antes de baixar qualquer coisa.
pub fn validate_request(url: &str, sha256: &str, name: &str) -> AppResult<()> {
    let rest = url.strip_prefix(DOWNLOAD_PREFIX).unwrap_or("");
    let ok_name = !name.is_empty()
        && !name.contains(['/', '\\', ':'])
        && !name.starts_with('.')
        && name.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c));
    if rest.is_empty() || rest.contains("..") || !rest.ends_with(name) || !ok_name || clean_sha(sha256).is_none() {
        return Err(AppError::Other("Pedido de atualização inválido; nada foi baixado.".into()));
    }
    Ok(())
}

async fn download(app: &AppHandle, url: &str, sha256: &str, dest: &Path) -> AppResult<()> {
    let fail = |e: reqwest::Error| AppError::Other(format!("Falha no download da atualização: {e}"));
    let response = reqwest::get(url).await.and_then(|r| r.error_for_status()).map_err(fail)?;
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
                let _ = app.emit("update-progress", percent);
            }
        }
    }
    file.flush()?;
    if hex(&hasher.finalize()) != sha256.to_ascii_lowercase() {
        let _ = std::fs::remove_file(dest);
        return Err(AppError::Other(
            "O arquivo baixado não confere com o SHA-256 publicado; nada foi instalado.".into(),
        ));
    }
    Ok(())
}

#[tauri::command]
pub async fn install_update(app: AppHandle, url: String, sha256: String, name: String) -> AppResult<()> {
    validate_request(&url, &sha256, &name)?;
    let dir = std::env::temp_dir().join(format!("capivatex-atualizacao-{}", std::process::id()));
    std::fs::create_dir_all(&dir)?;
    let dest = dir.join(&name);
    download(&app, &url, &sha256, &dest).await?;
    launch_installer(&app, &dest)
}

fn launch_installer(app: &AppHandle, file: &Path) -> AppResult<()> {
    #[cfg(target_os = "windows")]
    {
        // NSIS do Tauri: /P instalação passiva (só a barra de progresso) e /R reabre o app ao terminar.
        std::process::Command::new(file).args(["/P", "/R"]).spawn()?;
        app.exit(0);
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open").arg(file).spawn()?;
        let _ = app;
    }
    #[cfg(target_os = "linux")]
    {
        use std::os::unix::fs::PermissionsExt;
        let target = PathBuf::from(
            std::env::var_os("APPIMAGE").ok_or_else(|| AppError::Other("Atualização automática só no AppImage.".into()))?,
        );
        let staged = target.with_extension("AppImage.novo");
        std::fs::copy(file, &staged)?;
        std::fs::set_permissions(&staged, std::fs::Permissions::from_mode(0o755))?;
        std::fs::rename(&staged, &target)?;
        std::process::Command::new(&target).spawn()?;
        app.exit(0);
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    {
        let _ = (app, file);
        return Err(AppError::Other("Neste sistema a atualização é manual.".into()));
    }
    #[allow(unreachable_code)]
    Ok(())
}

/// Onde o instalador de cada sistema põe o BrUMaRe (o primeiro que existir é aberto).
pub fn brumare_candidates(os: &str, env: &dyn Fn(&str) -> Option<String>) -> Vec<PathBuf> {
    let home = env("HOME").or_else(|| env("USERPROFILE")).unwrap_or_default();
    match os {
        "windows" => {
            let mut v = Vec::new();
            if let Some(l) = env("LOCALAPPDATA") {
                v.push(PathBuf::from(&l).join("Programs").join("BrUMaRe").join("BrUMaRe.exe"));
                v.push(PathBuf::from(&l).join("BrUMaRe").join("BrUMaRe.exe"));
            }
            for k in ["ProgramFiles", "ProgramFiles(x86)"] {
                if let Some(p) = env(k) {
                    v.push(PathBuf::from(p).join("BrUMaRe").join("BrUMaRe.exe"));
                }
            }
            v
        }
        "macos" => vec![
            PathBuf::from("/Applications/BrUMaRe.app"),
            PathBuf::from(&home).join("Applications").join("BrUMaRe.app"),
        ],
        _ => vec![
            PathBuf::from(&home).join(".local/bin/brumare-gui"),
            PathBuf::from("/usr/local/bin/brumare-gui"),
            PathBuf::from("/usr/bin/brumare-gui"),
        ],
    }
}

/// Abre o BrUMaRe instalado. `false` se não achou (a interface então abre o site).
#[tauri::command]
pub fn open_brumare() -> bool {
    let env = |k: &str| std::env::var(k).ok();
    let Some(found) = brumare_candidates(std::env::consts::OS, &env).into_iter().find(|p| p.exists()) else {
        return false;
    };
    #[cfg(target_os = "macos")]
    let r = std::process::Command::new("open").arg(&found).spawn();
    #[cfg(not(target_os = "macos"))]
    let r = std::process::Command::new(&found).spawn();
    r.is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn release(tag: &str) -> Value {
        let base = format!("{DOWNLOAD_PREFIX}{tag}/");
        let d = format!("sha256:{}", "a".repeat(64));
        json!({"tag_name": tag, "html_url": "https://github.com/x/y", "body": "notas", "assets": [
            {"name": "CapivaTeX_9.0.0_x64-setup.exe", "browser_download_url": format!("{base}CapivaTeX_9.0.0_x64-setup.exe"), "digest": d},
            {"name": "CapivaTeX_9.0.0_aarch64.dmg", "browser_download_url": format!("{base}CapivaTeX_9.0.0_aarch64.dmg"), "digest": d},
            {"name": "CapivaTeX_9.0.0_x64.dmg", "browser_download_url": format!("{base}CapivaTeX_9.0.0_x64.dmg"), "digest": d},
            {"name": "CapivaTeX_9.0.0_amd64.AppImage", "browser_download_url": format!("{base}CapivaTeX_9.0.0_amd64.AppImage"), "digest": d},
            {"name": "CapivaTeX_9.0.0_amd64.deb", "browser_download_url": format!("{base}x.deb"), "digest": d}]})
    }

    #[test]
    fn compares_versions_numerically() {
        assert!(is_newer("1.11.0", "v1.12.0"));
        assert!(is_newer("1.9.9", "1.10.0"));
        assert!(!is_newer("1.11.0", "v1.11.0"));
        assert!(!is_newer("1.11.0", "1.2.0"));
        assert!(!is_newer("1.11.0", ""));
    }

    #[test]
    fn picks_the_installer_of_each_system() {
        let r = release("v9.0.0");
        let w = parse_release(&r, "1.11.0", "windows", "x86_64", false).unwrap();
        assert_eq!(w.name, "CapivaTeX_9.0.0_x64-setup.exe");
        assert!(w.installable && w.sha256 == "a".repeat(64) && !w.signed);
        assert!(parse_release(&r, "1.11.0", "macos", "aarch64", false).unwrap().name.ends_with("_aarch64.dmg"));
        assert!(parse_release(&r, "1.11.0", "macos", "x86_64", false).unwrap().name.ends_with("_x64.dmg"));
        assert!(parse_release(&r, "1.11.0", "linux", "x86_64", true).unwrap().name.ends_with(".AppImage"));
    }

    #[test]
    fn linux_without_appimage_goes_to_the_download_page() {
        let u = parse_release(&release("v9.0.0"), "1.11.0", "linux", "x86_64", false).unwrap();
        assert!(!u.installable && u.url.is_empty() && u.page.starts_with("https://github.com/"));
        assert!(parse_release(&release("v1.11.0"), "1.11.0", "windows", "x86_64", false).is_none());
    }

    #[test]
    fn refuses_foreign_urls_and_bad_hashes() {
        let ok = format!("{DOWNLOAD_PREFIX}v9.0.0/CapivaTeX_9.0.0_x64-setup.exe");
        let h = "a".repeat(64);
        assert!(validate_request(&ok, &h, "CapivaTeX_9.0.0_x64-setup.exe").is_ok());
        assert!(validate_request("https://evil.example/x.exe", &h, "x.exe").is_err());
        assert!(validate_request(&ok, "curto", "CapivaTeX_9.0.0_x64-setup.exe").is_err());
        assert!(validate_request(&format!("{DOWNLOAD_PREFIX}../x/a.exe"), &h, "a.exe").is_err());
        assert!(validate_request(&ok, &h, "..\\x.exe").is_err());
    }

    #[test]
    fn finds_brumare_in_each_system() {
        let env = |k: &str| match k {
            "LOCALAPPDATA" => Some("C:\\L".to_string()),
            "HOME" => Some("/h".to_string()),
            _ => None,
        };
        assert!(brumare_candidates("windows", &env)[0].ends_with("BrUMaRe.exe"));
        assert_eq!(brumare_candidates("macos", &env)[0], PathBuf::from("/Applications/BrUMaRe.app"));
        assert_eq!(brumare_candidates("linux", &env)[0], PathBuf::from("/h/.local/bin/brumare-gui"));
    }
}
