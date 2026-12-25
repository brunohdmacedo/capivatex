//! Operações do gerenciador de arquivos: criar, renomear/mover, excluir (lixeira),
//! enviar arquivos binários e importar projetos de ZIP. Tudo restrito às raízes registradas.
use crate::error::{AppError, AppResult};
use crate::project::{
    atomic_write, existing_inside, new_project_dir, prepare_write, summary, ProjectSummary, Roots,
};
use percent_encoding::percent_decode_str;
use std::io::{Cursor, Read};
use std::path::{Component, Path, PathBuf};
use tauri::{AppHandle, State};

/// Limites da importação de ZIP (proteção contra "zip bombs").
const MAX_ZIP_ENTRIES: usize = 5000;
const MAX_ZIP_TOTAL_BYTES: u64 = 1024 * 1024 * 1024;
const MAX_UPLOAD_BYTES: usize = 200 * 1024 * 1024;
/// Tamanho máximo do ZIP recebido (o corpo da chamada fica todo em memória).
const MAX_ZIP_BYTES: usize = 512 * 1024 * 1024;

#[tauri::command(async)]
pub fn create_file(roots: State<'_, Roots>, root: String, rel_path: String) -> AppResult<()> {
    let root = roots.check_root(&root)?;
    let (_, path) = prepare_write(&root, &rel_path)?;
    std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|e| already_exists(e, &rel_path))?;
    Ok(())
}

#[tauri::command(async)]
pub fn create_dir(roots: State<'_, Roots>, root: String, rel_path: String) -> AppResult<()> {
    let root = roots.check_root(&root)?;
    let (_, path) = prepare_write(&root, &rel_path)?;
    std::fs::create_dir(&path).map_err(|e| already_exists(e, &rel_path))?;
    Ok(())
}

/// Renomeia ou move (`to` pode estar em outra pasta do projeto). Nunca sobrescreve.
#[tauri::command(async)]
pub fn rename_path(
    roots: State<'_, Roots>,
    root: String,
    from: String,
    to: String,
) -> AppResult<()> {
    let root = roots.check_root(&root)?;
    rename_inside(&root, &from, &to)
}

pub fn rename_inside(root: &Path, from: &str, to: &str) -> AppResult<()> {
    let source = existing_inside(root, from)?;
    let target = crate::project::join_relative(root, to)?;
    if std::fs::symlink_metadata(&target).is_ok() {
        // Em sistemas que ignoram maiúsculas, "Main.tex" → "main.tex" aponta para o mesmo
        // arquivo: é uma renomeação válida, não um conflito.
        let same_file = crate::project::canonical(&target).is_ok_and(|t| t == source);
        if !(same_file && from != to && from.eq_ignore_ascii_case(to)) {
            return Err(AppError::Other(format!("Já existe: {to}")));
        }
        std::fs::rename(&source, &target)?;
        return Ok(());
    }
    // Uma pasta não pode ser movida para dentro de si mesma.
    if source.is_dir() && root.join(to).starts_with(&source) {
        return Err(AppError::Other(
            "Não é possível mover uma pasta para dentro dela mesma.".into(),
        ));
    }
    let (_, target) = prepare_write(root, to)?;
    std::fs::rename(&source, &target)?;
    Ok(())
}

/// Exclui movendo para a lixeira do sistema (recuperável); se o sistema não tiver lixeira (ou ela
/// falhar), apaga de vez da pasta, para o arquivo não continuar lá.
#[tauri::command(async)]
pub fn delete_path(roots: State<'_, Roots>, root: String, rel_path: String) -> AppResult<()> {
    let root = roots.check_root(&root)?;
    let path = existing_inside(&root, &rel_path)?;
    discard(&path)
}

#[cfg(not(target_os = "android"))]
fn discard(path: &std::path::Path) -> AppResult<()> {
    if trash::delete(path).is_ok() && !path.exists() {
        return Ok(());
    }
    remove_for_good(path)
}

/// O Android não tem lixeira do sistema acessível ao app: a exclusão é definitiva.
#[cfg(target_os = "android")]
fn discard(path: &std::path::Path) -> AppResult<()> {
    remove_for_good(path)
}

fn remove_for_good(path: &std::path::Path) -> AppResult<()> {
    if path.is_dir() {
        std::fs::remove_dir_all(path)?;
    } else {
        std::fs::remove_file(path)?;
    }
    Ok(())
}

pub(crate) fn header(request: &tauri::ipc::Request<'_>, name: &str) -> AppResult<String> {
    let raw = request
        .headers()
        .get(name)
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| AppError::Other(format!("Cabeçalho ausente: {name}")))?;
    Ok(percent_decode_str(raw).decode_utf8_lossy().into_owned())
}

pub(crate) fn body(request: &tauri::ipc::Request<'_>) -> AppResult<Vec<u8>> {
    match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => Ok(bytes.clone()),
        _ => Err(AppError::Other("Esperava dados binários.".into())),
    }
}

/// Upload de arquivo (imagem, PDF, .bib...). Corpo bruto; raiz e caminho em cabeçalhos
/// codificados em URI. Sobrescreve apenas se `x-overwrite: 1`.
#[tauri::command]
pub async fn write_binary(
    roots: State<'_, Roots>,
    request: tauri::ipc::Request<'_>,
) -> AppResult<()> {
    let root = roots.check_root(&header(&request, "x-root")?)?;
    let rel_path = header(&request, "x-path")?;
    let overwrite = header(&request, "x-overwrite")
        .map(|v| v == "1")
        .unwrap_or(false);
    let bytes = body(&request)?;
    if bytes.len() > MAX_UPLOAD_BYTES {
        return Err(AppError::Other(
            "Arquivo grande demais (máx. 200 MB).".into(),
        ));
    }
    tokio::task::spawn_blocking(move || {
        let (parent, path) = prepare_write(&root, &rel_path)?;
        if !overwrite && std::fs::symlink_metadata(&path).is_ok() {
            return Err(AppError::Other(format!("Já existe: {rel_path}")));
        }
        atomic_write(&parent, &path, &bytes)
    })
    .await
    .map_err(|e| AppError::Other(e.to_string()))?
}

/// Cria um projeto novo a partir de um ZIP (ex.: exportado do Overleaf).
#[tauri::command]
pub async fn import_zip(
    app: AppHandle,
    roots: State<'_, Roots>,
    request: tauri::ipc::Request<'_>,
) -> AppResult<ZipImport> {
    let name = header(&request, "x-name")?;
    let bytes = body(&request)?;
    if bytes.len() > MAX_ZIP_BYTES {
        return Err(AppError::Other("ZIP grande demais (máx. 512 MB).".into()));
    }
    let root = new_project_dir(&app, &name)?;
    let extract_root = root.clone();
    let result = tokio::task::spawn_blocking(move || extract_zip(&bytes, &extract_root))
        .await
        .map_err(|e| AppError::Other(e.to_string()))?;
    let skipped = match result {
        Ok(report) => report.skipped,
        Err(err) => {
            let _ = std::fs::remove_dir_all(&root);
            return Err(err);
        }
    };
    let root = roots.register(&root)?;
    Ok(ZipImport {
        project: summary(&root),
        skipped,
    })
}

/// Projeto importado e as entradas ignoradas (links, nomes inválidos no sistema, criptografadas).
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ZipImport {
    #[serde(flatten)]
    project: ProjectSummary,
    skipped: Vec<String>,
}

#[derive(Debug)]
pub struct ExtractReport {
    #[cfg_attr(not(test), allow(dead_code))] // verificado nos testes
    pub written: usize,
    pub skipped: Vec<String>,
}

/// Uma entrada do ZIP já validada.
struct Entry {
    path: PathBuf,
    is_dir: bool,
}

/// Extrai com segurança: só caminhos relativos normais (sem `..`, absolutos ou links),
/// limita entradas e bytes descompactados, e remove uma pasta-raiz única (comum em ZIPs).
pub fn extract_zip(bytes: &[u8], root: &Path) -> AppResult<ExtractReport> {
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes))
        .map_err(|e| AppError::Other(format!("ZIP inválido: {e}")))?;
    if archive.len() > MAX_ZIP_ENTRIES {
        return Err(AppError::Other("ZIP com arquivos demais.".into()));
    }
    let mut skipped = Vec::new();
    let entries: Vec<Option<Entry>> = (0..archive.len())
        .map(|i| match archive.by_index(i) {
            Ok(f) => {
                let entry = safe_entry(&f);
                if entry.is_none() && !is_junk(&entry_name(&f)) {
                    skipped.push(entry_name(&f));
                }
                entry
            }
            Err(e) => {
                skipped.push(format!("#{i} ({e})"));
                None
            }
        })
        .collect();
    let prefix = common_top_dir(&entries);
    let mut remaining = MAX_ZIP_TOTAL_BYTES;
    let mut written = 0;
    for (i, entry) in entries.iter().enumerate() {
        let Some(Entry { path: name, .. }) = entry else {
            continue;
        };
        let rel = match &prefix {
            Some(p) => match name.strip_prefix(p) {
                Ok(r) if !r.as_os_str().is_empty() => r.to_path_buf(),
                _ => continue,
            },
            None => name.clone(),
        };
        let rel = rel.to_string_lossy().replace('\\', "/");
        let mut file = archive
            .by_index(i)
            .map_err(|e| AppError::Other(format!("ZIP inválido: {e}")))?;
        if file.is_dir() {
            prepare_write(root, &format!("{rel}/.keep"))?;
            continue;
        }
        let (parent, path) = prepare_write(root, &rel)?;
        remaining -= stream_entry(&mut file, &parent, &path, remaining)?;
        written += 1;
    }
    if written == 0 {
        return Err(AppError::Other("O ZIP não contém arquivos.".into()));
    }
    Ok(ExtractReport { written, skipped })
}

/// Copia a entrada direto para o disco (sem carregá-la em memória), lendo no máximo o que
/// resta do orçamento: não confia no tamanho declarado no ZIP. Devolve os bytes gravados.
fn stream_entry(
    file: &mut impl Read,
    parent: &Path,
    path: &Path,
    remaining: u64,
) -> AppResult<u64> {
    let tmp = parent.join(format!(".zip-import.{}.capivatex-tmp", std::process::id()));
    let result = (|| {
        let mut out = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp)?;
        let copied = std::io::copy(&mut file.take(remaining + 1), &mut out)?;
        if copied > remaining {
            return Err(AppError::Other(
                "ZIP descompactado grande demais (máx. 1 GB).".into(),
            ));
        }
        drop(out);
        std::fs::rename(&tmp, path)?;
        Ok(copied)
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    result
}

/// Metadados do macOS/Windows que não fazem parte do projeto (ignorados sem aviso).
fn is_junk(name: &str) -> bool {
    let name = name.trim_start_matches("./");
    name.starts_with("__MACOSX/")
        || name.ends_with(".DS_Store")
        || name.ends_with("Thumbs.db")
        || name.ends_with("desktop.ini")
}

/// Nome bruto da entrada (para avisos); nomes não decodificáveis viram "?".
fn entry_name(file: &zip::read::ZipFile<'_, Cursor<&[u8]>>) -> String {
    file.name()
        .map(|n| n.into_owned())
        .unwrap_or_else(|_| "?".into())
}

fn safe_entry(file: &zip::read::ZipFile<'_, Cursor<&[u8]>>) -> Option<Entry> {
    if file.is_symlink() || file.encrypted() || is_junk(&entry_name(file)) {
        return None;
    }
    // Valida o nome bruto: no Windows, `enclosed_name` leria "a:b.tex" como unidade "a:".
    let raw = entry_name(file);
    let raw_ok = raw
        .trim_start_matches("./")
        .trim_end_matches('/')
        .split('/')
        .all(crate::project::is_portable_name);
    if !raw_ok {
        return None;
    }
    let path = file.enclosed_name()?;
    let portable = path.components().all(|c| match c {
        Component::Normal(part) => part.to_str().is_some_and(crate::project::is_portable_name),
        _ => false,
    });
    (portable && path.components().next().is_some()).then_some(Entry {
        path,
        is_dir: file.is_dir(),
    })
}

/// Se todas as entradas estão sob uma única pasta, devolve essa pasta para ser removida.
/// A entrada da própria pasta (`proj/`), que zip/Finder/7-Zip incluem, não atrapalha.
fn common_top_dir(entries: &[Option<Entry>]) -> Option<PathBuf> {
    let mut top: Option<PathBuf> = None;
    for entry in entries.iter().flatten() {
        let mut parts = entry.path.components();
        let first = PathBuf::from(parts.next()?.as_os_str());
        if parts.next().is_none() && !entry.is_dir {
            return None; // um arquivo na raiz do ZIP: não há pasta comum
        }
        match &top {
            Some(t) if *t != first => return None,
            None => top = Some(first),
            _ => {}
        }
    }
    top
}

fn already_exists(e: std::io::Error, rel: &str) -> AppError {
    if e.kind() == std::io::ErrorKind::AlreadyExists {
        AppError::Other(format!("Já existe: {rel}"))
    } else {
        e.into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    fn make_zip(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut out = Cursor::new(Vec::new());
        let mut w = zip::ZipWriter::new(&mut out);
        for (name, data) in entries {
            if name.ends_with('/') {
                w.add_directory(*name, SimpleFileOptions::default())
                    .unwrap();
            } else {
                w.start_file(*name, SimpleFileOptions::default()).unwrap();
                w.write_all(data).unwrap();
            }
        }
        w.finish().unwrap();
        out.into_inner()
    }

    fn root() -> (tempfile::TempDir, PathBuf) {
        let dir = tempfile::tempdir().unwrap();
        let root = crate::project::canonical(dir.path()).unwrap();
        (dir, root)
    }

    #[test]
    fn zip_extracts_files_and_strips_single_top_folder() {
        let (_d, root) = root();
        let zip = make_zip(&[
            ("proj/main.tex", b"x"),
            ("proj/img/a.png", b"png"),
            ("__MACOSX/._main.tex", b""),
        ]);
        assert_eq!(extract_zip(&zip, &root).unwrap().written, 2);
        assert!(root.join("main.tex").is_file());
        assert!(root.join("img/a.png").is_file());
        assert!(!root.join("__MACOSX").exists());
    }

    #[test]
    fn zip_with_explicit_top_folder_entry_is_still_unwrapped() {
        let (_d, root) = root();
        let zip = make_zip(&[("proj/", b""), ("proj/main.tex", b"x"), ("proj/sec/", b"")]);
        extract_zip(&zip, &root).unwrap();
        assert!(root.join("main.tex").is_file());
        assert!(root.join("sec").is_dir());
        assert!(!root.join("proj").exists());
    }

    #[test]
    fn zip_entries_invalid_on_windows_are_skipped_and_reported() {
        let (_d, root) = root();
        let zip = make_zip(&[
            ("main.tex", b"x"),
            ("CON.tex", b"x"),
            ("a:b.tex", b"x"),
            ("trailing. ", b"x"),
            (".DS_Store", b""),
        ]);
        let report = extract_zip(&zip, &root).unwrap();
        assert_eq!(report.written, 1, "{:?}", report.skipped);
        assert_eq!(report.skipped.len(), 3, "{:?}", report.skipped);
        assert!(root.join("main.tex").is_file());
    }

    #[test]
    fn case_only_rename_works() {
        let (_d, root) = root();
        std::fs::write(root.join("Main.tex"), "m").unwrap();
        rename_inside(&root, "Main.tex", "main.tex").unwrap();
        let names: Vec<_> = std::fs::read_dir(&root)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        assert_eq!(names, vec!["main.tex".to_string()]);
    }

    #[test]
    fn zip_slip_entries_are_never_written_outside_the_root() {
        let (dir, root) = root();
        let zip = make_zip(&[("../evil.tex", b"x"), ("/abs.tex", b"x"), ("ok.tex", b"x")]);
        extract_zip(&zip, &root).unwrap();
        assert!(root.join("ok.tex").is_file());
        assert!(!dir.path().parent().unwrap().join("evil.tex").exists());
        let names: Vec<_> = std::fs::read_dir(&root)
            .unwrap()
            .map(|e| e.unwrap().file_name())
            .collect();
        assert!(
            !names.iter().any(|n| n.to_string_lossy().contains("evil")),
            "{names:?}"
        );
    }

    #[test]
    fn zip_with_no_files_or_garbage_is_rejected() {
        let (_d, root) = root();
        assert!(extract_zip(b"not a zip", &root).is_err());
        assert!(extract_zip(&make_zip(&[("../x", b"1")]), &root).is_err());
    }

    #[test]
    fn rename_moves_files_but_never_overwrites_or_escapes() {
        let (_d, root) = root();
        std::fs::write(root.join("a.tex"), "a").unwrap();
        std::fs::write(root.join("b.tex"), "b").unwrap();
        rename_inside(&root, "a.tex", "chapters/a.tex").unwrap();
        assert!(root.join("chapters/a.tex").is_file());
        assert!(rename_inside(&root, "b.tex", "chapters/a.tex").is_err());
        assert!(rename_inside(&root, "b.tex", "../b.tex").is_err());
        assert_eq!(
            std::fs::read_to_string(root.join("chapters/a.tex")).unwrap(),
            "a"
        );
    }

    #[test]
    fn a_folder_cannot_be_moved_into_itself() {
        let (_d, root) = root();
        std::fs::create_dir_all(root.join("dir/sub")).unwrap();
        assert!(rename_inside(&root, "dir", "dir/sub/dir").is_err());
        assert!(root.join("dir/sub").is_dir());
    }

    #[test]
    fn the_root_itself_cannot_be_targeted() {
        let (_d, root) = root();
        assert!(existing_inside(&root, ".").is_err());
        assert!(existing_inside(&root, "").is_err());
    }
}
