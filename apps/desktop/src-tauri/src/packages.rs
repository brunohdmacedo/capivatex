//! Gerenciador de pacotes da distribuição TeX do sistema (MiKTeX ou TeX Live).
//! O Tectonic baixa pacotes sozinho e não precisa de gerenciador.
use crate::error::{AppError, AppResult};
use crate::proc::command;
use serde::Serialize;
use std::path::PathBuf;
use std::time::Duration;

const LIST_TIMEOUT: Duration = Duration::from_secs(120);
const INSTALL_TIMEOUT: Duration = Duration::from_secs(900);

#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum ManagerKind {
    Miktex,
    Texlive,
    None,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct PackageInfo {
    pub id: String,
    pub title: String,
    pub installed: bool,
}

fn manager() -> (ManagerKind, Option<PathBuf>) {
    if let Some(p) = crate::tinytex::which("miktex") {
        return (ManagerKind::Miktex, Some(p));
    }
    if let Some(p) = crate::tinytex::which("tlmgr") {
        return (ManagerKind::Texlive, Some(p));
    }
    (ManagerKind::None, None)
}

/// MiKTeX instala pacotes faltantes durante a compilação se o motor recebe `-enable-installer`.
pub fn is_miktex_binary(path: &std::path::Path) -> bool {
    path.to_string_lossy()
        .to_ascii_lowercase()
        .contains("miktex")
}

/// Identificadores de pacote: letras, dígitos, `.`, `_`, `-`; nunca começam com `-`.
pub fn validate_package_id(id: &str) -> AppResult<&str> {
    let ok = !id.is_empty()
        && id.len() <= 100
        && id.chars().next().is_some_and(|c| c.is_ascii_alphanumeric())
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'));
    ok.then_some(id)
        .ok_or_else(|| AppError::InvalidName(id.to_string()))
}

/// Nome de arquivo procurado (ex.: "tikz-cd.sty"): sem barras e sem começar com `-`.
pub fn validate_file_name(name: &str) -> AppResult<&str> {
    // Nomes de arquivo TeX reais: letras, dígitos e poucos símbolos. O nome vem do log, que o
    // projeto controla, e vira um padrão de busca do tlmgr: nada além disso é aceito.
    let ok = !name.is_empty()
        && name.len() <= 200
        && !name.starts_with(['-', '.'])
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | '+'));
    ok.then_some(name)
        .ok_or_else(|| AppError::InvalidName(name.to_string()))
}

async fn run(program: &PathBuf, args: &[&str], timeout: Duration) -> AppResult<String> {
    let out = tokio::time::timeout(timeout, command(program).args(args).output())
        .await
        .map_err(|_| AppError::Other("O gerenciador de pacotes demorou demais.".into()))??;
    let stdout = String::from_utf8_lossy(&out.stdout).into_owned();
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        let detail = stderr
            .lines()
            .chain(stdout.lines())
            .rev()
            .find(|l| !l.trim().is_empty());
        return Err(AppError::Other(format!(
            "Falha no gerenciador de pacotes: {}",
            detail.unwrap_or("erro desconhecido").trim()
        )));
    }
    Ok(stdout)
}

/// `miktex packages list --template "{id}\t{isInstalled}\t{title}"`, sem pacotes `__doc`.
pub fn parse_miktex_list(text: &str) -> Vec<PackageInfo> {
    text.lines()
        .filter_map(|line| {
            let mut parts = line.splitn(3, '\t');
            let id = parts.next()?.trim();
            let installed = parts.next()? == "true";
            let title = parts.next().unwrap_or_default().trim();
            (!id.is_empty() && !id.contains("__")).then(|| PackageInfo {
                id: id.into(),
                title: title.into(),
                installed,
            })
        })
        .collect()
}

/// `tlmgr info --data name,installed,shortdesc`: "nome,1,descrição, com vírgulas".
pub fn parse_tlmgr_list(text: &str) -> Vec<PackageInfo> {
    text.lines()
        .filter_map(|line| {
            let mut parts = line.splitn(3, ',');
            let id = parts.next()?.trim();
            let installed = parts.next()? == "1";
            let title = parts.next().unwrap_or_default().trim().trim_matches('"');
            // Pacotes binários por plataforma (ex.: "foo.windows") poluem a lista.
            (!id.is_empty() && !id.contains('.')).then(|| PackageInfo {
                id: id.into(),
                title: title.into(),
                installed,
            })
        })
        .collect()
}

/// Em `miktex packages list --template "{id}\t{runFiles}"`, acha o pacote que contém `file`.
pub fn miktex_package_for_file(listing: &str, file: &str) -> Option<String> {
    let suffix = format!("/{file}");
    listing.lines().find_map(|line| {
        let (id, files) = line.split_once('\t')?;
        let found = files.split(';').any(|f| f.ends_with(&suffix));
        (found && !id.contains("__")).then(|| id.trim().to_string())
    })
}

/// Saída de `tlmgr search --global --file /file`: linhas "pacote:" seguidas de caminhos.
pub fn tlmgr_package_for_file(listing: &str, file: &str) -> Option<String> {
    let suffix = format!("/{file}");
    let mut current: Option<&str> = None;
    for line in listing.lines() {
        if let Some(name) = line
            .strip_suffix(':')
            .filter(|l| !l.starts_with(char::is_whitespace))
        {
            current = Some(name.trim());
        } else if line.trim().ends_with(&suffix) {
            if let Some(name) = current {
                return Some(name.to_string());
            }
        }
    }
    None
}

#[derive(Serialize)]
pub struct ManagerInfo {
    kind: ManagerKind,
}

#[tauri::command]
pub async fn package_manager() -> ManagerInfo {
    ManagerInfo { kind: manager().0 }
}

#[tauri::command]
pub async fn list_packages() -> AppResult<Vec<PackageInfo>> {
    match manager() {
        (ManagerKind::Miktex, Some(p)) => {
            let out = run(
                &p,
                &[
                    "packages",
                    "list",
                    "--template",
                    "{id}\t{isInstalled}\t{title}",
                ],
                LIST_TIMEOUT,
            )
            .await?;
            Ok(parse_miktex_list(&out))
        }
        (ManagerKind::Texlive, Some(p)) => {
            let out = run(
                &p,
                &["info", "--data", "name,installed,shortdesc"],
                LIST_TIMEOUT,
            )
            .await?;
            Ok(parse_tlmgr_list(&out))
        }
        _ => Ok(Vec::new()),
    }
}

async fn change(action: &str, id: &str) -> AppResult<()> {
    let id = validate_package_id(id)?;
    match manager() {
        (ManagerKind::Miktex, Some(p)) => run(&p, &["packages", action, id], INSTALL_TIMEOUT)
            .await
            .map(drop),
        (ManagerKind::Texlive, Some(p)) => run(&p, &[action, id], INSTALL_TIMEOUT).await.map(drop),
        _ => Err(AppError::EngineUnavailable(
            "gerenciador de pacotes (MiKTeX ou TeX Live)".into(),
        )),
    }
}

#[tauri::command]
pub async fn install_package(id: String) -> AppResult<()> {
    change("install", &id).await
}

#[tauri::command]
pub async fn remove_package(id: String) -> AppResult<()> {
    change("remove", &id).await
}

/// Descobre qual pacote fornece um arquivo (ex.: o `.sty` de um erro "File not found").
#[tauri::command]
pub async fn find_package_for_file(file: String) -> AppResult<Option<String>> {
    let file = validate_file_name(&file)?;
    match manager() {
        (ManagerKind::Miktex, Some(p)) => {
            let out = run(
                &p,
                &["packages", "list", "--template", "{id}\t{runFiles}"],
                LIST_TIMEOUT,
            )
            .await?;
            Ok(miktex_package_for_file(&out, file))
        }
        (ManagerKind::Texlive, Some(p)) => {
            // tlmgr trata o padrão como expressão regular.
            let pattern = format!("/{}$", file.replace('.', "\\.").replace('+', "\\+"));
            let out = run(
                &p,
                &["search", "--global", "--file", &pattern],
                LIST_TIMEOUT,
            )
            .await?;
            Ok(tlmgr_package_for_file(&out, file))
        }
        _ => Ok(None),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn package_ids_cannot_be_options_or_paths() {
        assert!(validate_package_id("tikz-cd").is_ok());
        assert!(validate_package_id("l3kernel").is_ok());
        for bad in ["-all", "", "../x", "a b", "a;b", "--force"] {
            assert!(validate_package_id(bad).is_err(), "{bad}");
        }
        assert!(validate_file_name("tikz-cd.sty").is_ok());
        assert!(validate_file_name("../x.sty").is_err());
        assert!(validate_file_name("-x.sty").is_err());
    }

    #[test]
    fn parses_miktex_listing_and_skips_doc_packages() {
        let list = parse_miktex_list("amsmath\ttrue\tAMS math\nfoo__doc\tfalse\tdoc\ntikz-cd\tfalse\tCommutative, diagrams\n");
        assert_eq!(
            list,
            vec![
                PackageInfo {
                    id: "amsmath".into(),
                    title: "AMS math".into(),
                    installed: true
                },
                PackageInfo {
                    id: "tikz-cd".into(),
                    title: "Commutative, diagrams".into(),
                    installed: false
                },
            ]
        );
    }

    #[test]
    fn parses_tlmgr_listing_with_commas_in_descriptions() {
        let list = parse_tlmgr_list(
            "geometry,1,Flexible and complete, interface\nbiber.windows,0,x\ntikz-cd,0,Diagrams\n",
        );
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].title, "Flexible and complete, interface");
        assert!(list[0].installed && !list[1].installed);
    }

    #[test]
    fn finds_the_package_that_provides_a_file() {
        let miktex = "amsmath\ttexmf/tex/latex/amsmath/amsmath.sty\ntikz-cd\ttexmf/tpm/packages/tikz-cd.tpm;texmf/tex/latex/tikz-cd/tikz-cd.sty\n";
        assert_eq!(
            miktex_package_for_file(miktex, "tikz-cd.sty").as_deref(),
            Some("tikz-cd")
        );
        assert_eq!(miktex_package_for_file(miktex, "cd.sty"), None);
        let tl = "tlmgr: package repository https://x\ntikz-cd:\n\ttexmf-dist/tex/latex/tikz-cd/tikz-cd.sty\n";
        assert_eq!(
            tlmgr_package_for_file(tl, "tikz-cd.sty").as_deref(),
            Some("tikz-cd")
        );
    }

    #[test]
    fn detects_miktex_binaries_by_path() {
        assert!(is_miktex_binary(std::path::Path::new(
            r"C:\Users\u\AppData\Local\Programs\MiKTeX\miktex\bin\x64\pdflatex.exe"
        )));
        assert!(!is_miktex_binary(std::path::Path::new("/usr/bin/pdflatex")));
    }
}
