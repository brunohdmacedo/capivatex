//! Detecção dos motores: Tectonic embarcado (sidecar) e TeX do sistema (MiKTeX / TeX Live).
use crate::proc::command;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::time::Duration;

const VERSION_TIMEOUT: Duration = Duration::from_secs(15);

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum EngineId {
    Tectonic,
    Pdflatex,
    Xelatex,
    Lualatex,
}

impl EngineId {
    pub fn binary(self) -> &'static str {
        match self {
            EngineId::Tectonic => "tectonic",
            EngineId::Pdflatex => "pdflatex",
            EngineId::Xelatex => "xelatex",
            EngineId::Lualatex => "lualatex",
        }
    }
    fn fallback_label(self) -> &'static str {
        match self {
            EngineId::Pdflatex => "pdfLaTeX (via Tectonic)",
            EngineId::Xelatex => "XeLaTeX (via Tectonic)",
            other => other.label(),
        }
    }
    fn label(self) -> &'static str {
        match self {
            EngineId::Tectonic => "Tectonic (XeTeX)",
            EngineId::Pdflatex => "pdfLaTeX",
            EngineId::Xelatex => "XeLaTeX",
            EngineId::Lualatex => "LuaLaTeX",
        }
    }
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct EngineInfo {
    pub id: EngineId,
    pub label: &'static str,
    pub source: &'static str,
    pub available: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub distribution: Option<String>,
}

/// Caminho do Tectonic embarcado: o Tauri copia o sidecar ao lado do executável.
pub fn bundled_tectonic() -> Option<PathBuf> {
    let dir = std::env::current_exe().ok()?.parent()?.to_path_buf();
    let path = dir.join(format!("tectonic{}", std::env::consts::EXE_SUFFIX));
    path.is_file().then_some(path)
}

fn is_tectonic_path(p: &std::path::Path) -> bool {
    p.file_stem().is_some_and(|n| n == "tectonic")
}

/// Resolve o executável de um motor (embarcado tem prioridade para o Tectonic).
pub fn resolve(id: EngineId) -> Option<(PathBuf, &'static str)> {
    if id == EngineId::Tectonic {
        if let Some(p) = bundled_tectonic() {
            return Some((p, "bundled"));
        }
    }
    crate::tinytex::which(id.binary()).map(|p| (p, "system"))
}

/// latexmk só é útil se houver Perl (no Windows, o MiKTeX não traz Perl por padrão).
pub fn latexmk() -> Option<PathBuf> {
    let path = crate::tinytex::which("latexmk")?;
    if cfg!(windows) && crate::tinytex::which("perl").is_none() {
        return None;
    }
    Some(path)
}

/// Motor que de fato roda o pedido. pdfLaTeX e XeLaTeX caem no Tectonic embarcado quando o
/// computador não tem TeX instalado (o Tectonic é XeTeX e aceita documentos pdfLaTeX comuns);
/// LuaLaTeX só existe com TeX instalado.
pub fn effective(id: EngineId) -> Option<(PathBuf, EngineId, &'static str)> {
    if let Some((path, source)) = resolve(id) {
        return Some((path, id, source));
    }
    match id {
        EngineId::Pdflatex | EngineId::Xelatex => {
            bundled_tectonic().map(|p| (p, EngineId::Tectonic, "bundled"))
        }
        _ => None,
    }
}

pub fn distribution_from_version(text: &str) -> Option<String> {
    if text.contains("MiKTeX") {
        Some("MiKTeX".into())
    } else if text.contains("TeX Live") {
        Some("TeX Live".into())
    } else {
        None
    }
}

async fn version_of(path: &PathBuf) -> Option<String> {
    let run = command(path).arg("--version").output();
    let out = tokio::time::timeout(VERSION_TIMEOUT, run)
        .await
        .ok()?
        .ok()?;
    let text = String::from_utf8_lossy(&out.stdout);
    Some(text.lines().next().unwrap_or_default().trim().to_string())
}

async fn detect_one(id: EngineId) -> EngineInfo {
    let resolved = effective(id).map(|(p, _, s)| (p, s));
    let version = match &resolved {
        Some((p, _)) => version_of(p).await,
        None => None,
    };
    EngineInfo {
        id,
        label: if resolved
            .as_ref()
            .is_some_and(|(p, _)| id != EngineId::Tectonic && is_tectonic_path(p))
        {
            id.fallback_label()
        } else {
            id.label()
        },
        source: resolved.as_ref().map(|(_, s)| *s).unwrap_or("system"),
        available: resolved.is_some(),
        distribution: version.as_deref().and_then(distribution_from_version),
        version,
        path: resolved.map(|(p, _)| p.to_string_lossy().into_owned()),
    }
}

#[tauri::command]
pub async fn detect_engines() -> Vec<EngineInfo> {
    let ids = [
        EngineId::Tectonic,
        EngineId::Pdflatex,
        EngineId::Xelatex,
        EngineId::Lualatex,
    ];
    let tasks = ids.map(|id| tokio::spawn(detect_one(id)));
    let mut out = Vec::with_capacity(ids.len());
    for task in tasks {
        if let Ok(info) = task.await {
            out.push(info);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_distribution() {
        assert_eq!(
            distribution_from_version("MiKTeX-pdfTeX 4.23 (MiKTeX 25.12)").as_deref(),
            Some("MiKTeX")
        );
        assert_eq!(
            distribution_from_version("pdfTeX 3.14 (TeX Live 2026)").as_deref(),
            Some("TeX Live")
        );
        assert_eq!(distribution_from_version("Tectonic 0.17.0"), None);
    }

    #[test]
    fn lualatex_has_no_fallback() {
        assert!(matches!(EngineId::Lualatex.fallback_label(), "LuaLaTeX"));
    }

    #[test]
    fn engine_ids_serialize_lowercase() {
        assert_eq!(
            serde_json::to_string(&EngineId::Pdflatex).unwrap(),
            "\"pdflatex\""
        );
        let id: EngineId = serde_json::from_str("\"tectonic\"").unwrap();
        assert_eq!(id, EngineId::Tectonic);
    }
}
