//! Compilação em segundo plano. A saída é transmitida à UI pelo evento `compile://output`.
use crate::engines::{self, EngineId};
use crate::error::{AppError, AppResult};
use crate::proc::command;
use crate::project::{join_relative, Roots};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, State};
use tokio::io::{AsyncBufReadExt, AsyncRead, BufReader};

const PUMP_GRACE: Duration = Duration::from_secs(5);
use tokio::sync::Mutex;

const COMPILE_TIMEOUT: Duration = Duration::from_secs(600);
const BUILD_DIR: &str = ".capivatex/build";
pub const OUTPUT_EVENT: &str = "compile://output";

/// Impede duas compilações simultâneas (a UI também desabilita o botão).
#[derive(Default)]
pub struct CompileLock(Mutex<()>);

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CompileRequest {
    pub project_root: String,
    pub main_file: String,
    pub engine: EngineId,
    /// MiKTeX: instalar automaticamente pacotes faltantes durante a compilação.
    #[serde(default = "default_true")]
    pub auto_install: bool,
}

fn default_true() -> bool {
    true
}

/// MiKTeX aceita `-enable-installer`/`-disable-installer`; outras distribuições não.
/// A opção entra antes do arquivo principal (último argumento).
pub fn with_installer_option(mut step: Step, enable: bool, via_latexmk: bool) -> Step {
    let flag = if enable {
        "-enable-installer"
    } else {
        "-disable-installer"
    };
    let arg = if via_latexmk {
        format!("-latexoption={flag}")
    } else {
        flag.to_string()
    };
    let at = step.args.len().saturating_sub(1);
    step.args.insert(at, arg);
    step
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CompileResult {
    pub success: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pdf_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub synctex_path: Option<String>,
    pub log: String,
    pub duration_ms: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exit_code: Option<i32>,
}

/// Um passo da compilação: programa + argumentos, executado na raiz do projeto.
#[derive(Debug, PartialEq)]
pub struct Step {
    pub program: PathBuf,
    pub args: Vec<String>,
}

pub fn tectonic_step(exe: PathBuf, main_rel: &str, outdir: &str) -> Step {
    Step {
        program: exe,
        args: [
            "-X",
            "compile",
            main_rel,
            "--untrusted",
            "--synctex",
            "--keep-logs",
            "--keep-intermediates",
            "--outdir",
            outdir,
        ]
        .map(String::from)
        .to_vec(),
    }
}

pub fn latexmk_step(latexmk: PathBuf, engine: EngineId, main_rel: &str, outdir: &str) -> Step {
    let mode = match engine {
        EngineId::Xelatex => "-pdfxe",
        EngineId::Lualatex => "-pdflua",
        _ => "-pdf",
    };
    Step {
        program: latexmk,
        args: vec![
            mode.into(),
            // Segurança: não executa latexmkrc do projeto (é código Perl) nem shell-escape.
            "-norc".into(),
            "-latexoption=-no-shell-escape".into(),
            "-f".into(),
            // Recompilar sempre recompila (senão o latexmk pode considerar o PDF atualizado).
            "-g".into(),
            "-synctex=1".into(),
            "-interaction=nonstopmode".into(),
            "-file-line-error".into(),
            format!("-outdir={outdir}"),
            main_rel.into(),
        ],
    }
}

pub fn engine_step(exe: PathBuf, main_rel: &str, outdir: &str) -> Step {
    Step {
        program: exe,
        args: vec![
            "-no-shell-escape".into(),
            "-synctex=1".into(),
            "-interaction=nonstopmode".into(),
            "-file-line-error".into(),
            format!("-output-directory={outdir}"),
            main_rel.into(),
        ],
    }
}

/// Decide qual ferramenta bibliográfica rodar a partir dos auxiliares gerados.
pub fn bibliography_tool(outdir: &Path, stem: &str) -> Option<&'static str> {
    if outdir.join(format!("{stem}.bcf")).is_file() {
        return Some("biber");
    }
    let aux = std::fs::read_to_string(outdir.join(format!("{stem}.aux"))).unwrap_or_default();
    aux.contains("\\bibdata").then_some("bibtex")
}

/// Recusa nomes que o motor interpretaria como opção (ex.: "-shell-escape") e não-.tex.
pub fn validate_main_file(main_rel: &str) -> AppResult<()> {
    let starts_with_dash = main_rel.split('/').any(|c| c.starts_with('-'));
    if starts_with_dash || !main_rel.to_ascii_lowercase().ends_with(".tex") {
        return Err(AppError::Other(format!(
            "Arquivo principal inválido: {main_rel}"
        )));
    }
    Ok(())
}

fn file_stem(main_rel: &str) -> AppResult<String> {
    Path::new(main_rel)
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .ok_or_else(|| AppError::Other(format!("Arquivo principal inválido: {main_rel}")))
}

/// Lê a saída linha a linha aceitando bytes não-UTF-8 (MiKTeX usa a code page do Windows).
async fn pump<R: AsyncRead + Unpin>(app: AppHandle, reader: R) -> String {
    let mut reader = BufReader::new(reader);
    let mut collected = String::new();
    let mut buf = Vec::new();
    loop {
        buf.clear();
        match reader.read_until(b'\n', &mut buf).await {
            Ok(0) | Err(_) => break,
            Ok(_) => {
                let line = String::from_utf8_lossy(&buf);
                let line = line.trim_end_matches(['\r', '\n']);
                let _ = app.emit(OUTPUT_EVENT, line);
                collected.push_str(line);
                collected.push('\n');
            }
        }
    }
    collected
}

/// Encerra o processo e todos os filhos (latexmk dispara pdflatex, bibtex...).
async fn kill_tree(child: &mut tokio::process::Child) {
    #[cfg(windows)]
    if let Some(pid) = child.id() {
        let _ = command("taskkill")
            .args(["/T", "/F", "/PID", &pid.to_string()])
            .status()
            .await;
    }
    let _ = child.kill().await;
}

/// Executa um passo transmitindo stdout/stderr; devolve (código de saída, saída capturada).
async fn run_step(
    app: &AppHandle,
    root: &Path,
    step: &Step,
    deadline: Instant,
) -> AppResult<(Option<i32>, String)> {
    let _ = app.emit(
        OUTPUT_EVENT,
        format!("Running '{}'", step.program.display()),
    );
    let mut child = command(&step.program)
        .args(&step.args)
        .current_dir(root)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| {
            AppError::Other(format!("Falha ao iniciar {}: {e}", step.program.display()))
        })?;
    let out = tokio::spawn(pump(
        app.clone(),
        child.stdout.take().expect("stdout piped"),
    ));
    let err = tokio::spawn(pump(
        app.clone(),
        child.stderr.take().expect("stderr piped"),
    ));
    let remaining = deadline.saturating_duration_since(Instant::now());
    let status = match tokio::time::timeout(remaining, child.wait()).await {
        Ok(status) => status?,
        Err(_) => {
            kill_tree(&mut child).await;
            return Err(AppError::Other(
                "Tempo limite de compilação excedido (10 min).".into(),
            ));
        }
    };
    // Um neto pode manter o pipe aberto: não espera a saída para sempre.
    let mut captured = tokio::time::timeout(PUMP_GRACE, out)
        .await
        .ok()
        .and_then(Result::ok)
        .unwrap_or_default();
    captured.push_str(
        &tokio::time::timeout(PUMP_GRACE, err)
            .await
            .ok()
            .and_then(Result::ok)
            .unwrap_or_default(),
    );
    Ok((status.code(), captured))
}

async fn run_manual_pipeline(
    app: &AppHandle,
    root: &Path,
    first: Step,
    outdir_rel: &str,
    stem: &str,
    deadline: Instant,
) -> AppResult<(Option<i32>, String)> {
    let outdir = root.join(outdir_rel);
    let (mut code, mut captured) = run_step(app, root, &first, deadline).await?;
    if let Some(tool) = bibliography_tool(&outdir, stem) {
        if let Some(tool_path) = crate::tinytex::which(tool) {
            // Roda na raiz para achar os .bib; aponta para o auxiliar no diretório de saída.
            let step = Step {
                program: tool_path,
                args: vec![format!("{outdir_rel}/{stem}")],
            };
            let (_, out) = run_step(app, root, &step, deadline).await?;
            captured.push_str(&out);
        }
        for _ in 0..2 {
            let (c, out) = run_step(app, root, &first, deadline).await?;
            code = c;
            captured.push_str(&out);
        }
    }
    Ok((code, captured))
}

#[tauri::command]
pub async fn compile(
    app: AppHandle,
    roots: State<'_, Roots>,
    lock: State<'_, CompileLock>,
    req: CompileRequest,
) -> AppResult<CompileResult> {
    // Compilações são serializadas: a próxima espera a anterior terminar.
    let _guard = lock.0.lock().await;
    let root = roots.check_root(&req.project_root)?;
    let main_path = join_relative(&root, &req.main_file)?;
    if !main_path.is_file() {
        return Err(AppError::Other(format!(
            "Arquivo principal não encontrado: {}",
            req.main_file
        )));
    }
    let main_rel = req.main_file.replace('\\', "/");
    validate_main_file(&main_rel)?;
    if !dunce::canonicalize(&main_path)?.starts_with(&root) {
        return Err(AppError::PathNotAllowed(req.main_file));
    }
    let stem = file_stem(&main_rel)?;
    let outdir = root.join(BUILD_DIR);
    std::fs::create_dir_all(&outdir)?;
    // Um link simbólico em .capivatex faria o TeX escrever fora do projeto.
    let outdir = dunce::canonicalize(&outdir)?;
    if !outdir.starts_with(&root) {
        return Err(AppError::PathNotAllowed(BUILD_DIR.into()));
    }

    let (exe, engine_id, _) = engines::effective(req.engine)
        .ok_or_else(|| AppError::EngineUnavailable(req.engine.binary().to_string()))?;
    let miktex = crate::packages::is_miktex_binary(&exe);

    let started = Instant::now();
    let deadline = started + COMPILE_TIMEOUT;
    let (exit_code, captured) = match engine_id {
        EngineId::Tectonic => {
            run_step(
                &app,
                &root,
                &tectonic_step(exe, &main_rel, BUILD_DIR),
                deadline,
            )
            .await?
        }
        engine => match engines::latexmk() {
            Some(lmk) => {
                let mut step = latexmk_step(lmk, engine, &main_rel, BUILD_DIR);
                if miktex {
                    step = with_installer_option(step, req.auto_install, true);
                }
                run_step(&app, &root, &step, deadline).await?
            }
            None => {
                let mut first = engine_step(exe, &main_rel, BUILD_DIR);
                if miktex {
                    first = with_installer_option(first, req.auto_install, false);
                }
                run_manual_pipeline(&app, &root, first, BUILD_DIR, &stem, deadline).await?
            }
        },
    };

    let pdf = outdir.join(format!("{stem}.pdf"));
    let synctex = outdir.join(format!("{stem}.synctex.gz"));
    let tex_log = std::fs::read(outdir.join(format!("{stem}.log")))
        .map(|b| String::from_utf8_lossy(&b).into_owned())
        .unwrap_or_default();
    let log = if tex_log.is_empty() {
        captured
    } else {
        format!("{tex_log}\n\n===== saída do compilador =====\n{captured}")
    };
    let pdf_fresh = std::fs::metadata(&pdf)
        .and_then(|m| m.modified())
        .map(|t| t.elapsed().map(|e| e <= started.elapsed()).unwrap_or(true))
        .unwrap_or(false);

    Ok(CompileResult {
        success: exit_code == Some(0) && pdf_fresh,
        // Só devolve PDF gerado nesta compilação; a UI mantém o anterior em caso de falha.
        pdf_path: pdf_fresh.then(|| pdf.to_string_lossy().into_owned()),
        synctex_path: synctex
            .is_file()
            .then(|| synctex.to_string_lossy().into_owned()),
        log,
        duration_ms: started.elapsed().as_millis() as u64,
        exit_code,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn latexmk_mode_follows_engine() {
        let s = latexmk_step(
            "latexmk".into(),
            EngineId::Xelatex,
            "main.tex",
            ".capivatex/build",
        );
        assert_eq!(s.args[0], "-pdfxe");
        assert!(
            s.args.contains(&"-g".to_string()),
            "deve forçar recompilação"
        );
        assert!(s.args.contains(&"-outdir=.capivatex/build".to_string()));
        assert_eq!(s.args.last().unwrap(), "main.tex");
        let s = latexmk_step("latexmk".into(), EngineId::Pdflatex, "main.tex", "o");
        assert_eq!(s.args[0], "-pdf");
    }

    #[test]
    fn installer_option_goes_before_the_main_file() {
        let s = with_installer_option(engine_step("pdflatex".into(), "main.tex", "o"), true, false);
        assert_eq!(s.args[s.args.len() - 2], "-enable-installer");
        assert_eq!(s.args.last().unwrap(), "main.tex");
        let lmk = latexmk_step("latexmk".into(), EngineId::Pdflatex, "main.tex", "o");
        let s = with_installer_option(lmk, false, true);
        assert!(s
            .args
            .contains(&"-latexoption=-disable-installer".to_string()));
        assert_eq!(s.args.last().unwrap(), "main.tex");
    }

    #[test]
    fn engines_never_get_shell_escape_or_rc_files() {
        let lmk = latexmk_step("latexmk".into(), EngineId::Pdflatex, "main.tex", "o");
        assert!(lmk.args.contains(&"-norc".to_string()));
        assert!(lmk
            .args
            .contains(&"-latexoption=-no-shell-escape".to_string()));
        assert!(engine_step("pdflatex".into(), "main.tex", "o")
            .args
            .contains(&"-no-shell-escape".to_string()));
        assert!(tectonic_step("tectonic".into(), "main.tex", "o")
            .args
            .contains(&"--untrusted".to_string()));
        for s in [&lmk, &engine_step("x".into(), "main.tex", "o")] {
            assert!(!s
                .args
                .iter()
                .any(|a| a.contains("shell-escape") && !a.contains("no-shell-escape")));
        }
    }

    #[test]
    fn main_file_cannot_look_like_an_option() {
        assert!(validate_main_file("main.tex").is_ok());
        assert!(validate_main_file("cap/tese.tex").is_ok());
        assert!(validate_main_file("-shell-escape").is_err());
        assert!(validate_main_file("-x.tex").is_err());
        assert!(validate_main_file("dir/-x.tex").is_err());
        assert!(validate_main_file("main.sty").is_err());
    }

    #[test]
    fn tectonic_step_keeps_logs_and_synctex() {
        let s = tectonic_step("tectonic".into(), "main.tex", "out");
        assert!(s.args.iter().any(|a| a == "--synctex"));
        assert!(s.args.iter().any(|a| a == "--keep-logs"));
    }

    #[test]
    fn detects_bibliography_tool() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(bibliography_tool(dir.path(), "main"), None);
        std::fs::write(dir.path().join("main.aux"), "\\bibdata{refs}").unwrap();
        assert_eq!(bibliography_tool(dir.path(), "main"), Some("bibtex"));
        std::fs::write(dir.path().join("main.bcf"), "").unwrap();
        assert_eq!(bibliography_tool(dir.path(), "main"), Some("biber"));
    }

    #[test]
    fn deserializes_request_from_ui() {
        let req: CompileRequest = serde_json::from_str(
            r#"{"projectRoot":"C:/p","mainFile":"main.tex","engine":"xelatex"}"#,
        )
        .unwrap();
        assert_eq!(req.engine, EngineId::Xelatex);
        assert_eq!(req.main_file, "main.tex");
    }
}
