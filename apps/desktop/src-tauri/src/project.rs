//! Projetos no sistema de arquivos. Todo acesso passa por `Roots`, que só libera
//! caminhos dentro de raízes de projeto abertas explicitamente pelo usuário.
use crate::error::{AppError, AppResult};
use crate::template;
use serde::Serialize;
use std::collections::HashSet;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

static TMP_COUNTER: AtomicU64 = AtomicU64::new(0);

const MAX_TREE_ENTRIES: usize = 5000;
const SKIPPED_DIRS: &[&str] = &[".capivatex", ".git", "node_modules", "__MACOSX"];

#[derive(Default)]
pub struct Roots(Mutex<HashSet<PathBuf>>);

impl Roots {
    pub fn register(&self, root: &Path) -> AppResult<PathBuf> {
        let canonical = canonical(root)?;
        if !canonical.is_dir() {
            return Err(AppError::Other(format!(
                "Não é uma pasta: {}",
                root.display()
            )));
        }
        self.0.lock().expect("roots lock").insert(canonical.clone());
        Ok(canonical)
    }

    /// Garante que `root` é uma raiz registrada e a devolve canônica.
    pub fn check_root(&self, root: &str) -> AppResult<PathBuf> {
        let canonical = canonical(Path::new(root))?;
        if self.0.lock().expect("roots lock").contains(&canonical) {
            Ok(canonical)
        } else {
            Err(AppError::PathNotAllowed(root.to_string()))
        }
    }

    /// Valida um caminho absoluto qualquer contra todas as raízes.
    pub fn check_absolute(&self, path: &str) -> AppResult<PathBuf> {
        let canonical = canonical(Path::new(path))?;
        let roots = self.0.lock().expect("roots lock");
        if roots.iter().any(|r| canonical.starts_with(r)) {
            Ok(canonical)
        } else {
            Err(AppError::PathNotAllowed(path.to_string()))
        }
    }
}

pub(crate) fn canonical(p: &Path) -> AppResult<PathBuf> {
    Ok(dunce::canonicalize(p)?)
}

/// Junta `rel` à raiz recusando caminhos absolutos e componentes `..`.
pub fn join_relative(root: &Path, rel: &str) -> AppResult<PathBuf> {
    let rel_path = Path::new(rel);
    let safe = rel_path
        .components()
        .all(|c| matches!(c, Component::Normal(_) | Component::CurDir));
    if rel.is_empty() || !safe {
        return Err(AppError::PathNotAllowed(rel.to_string()));
    }
    Ok(root.join(rel_path))
}

/// Nomes reservados do Windows (sem extensão ou com qualquer extensão: `CON.tex` também é).
const WINDOWS_RESERVED: [&str; 22] = [
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

/// Um componente de caminho que funciona em Windows, macOS e Linux (mesmas regras de
/// `validateFileName` no front-end).
pub(crate) fn is_portable_name(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or("").trim_end();
    !name.is_empty()
        && name.chars().count() <= 255
        && !name.ends_with(['.', ' '])
        && !name.starts_with(char::is_whitespace)
        && !name
            .chars()
            .any(|c| c.is_control() || "<>:\"/\\|?*".contains(c))
        && !WINDOWS_RESERVED
            .iter()
            .any(|r| r.eq_ignore_ascii_case(stem))
}

pub fn validate_project_name(name: &str) -> AppResult<&str> {
    let trimmed = name.trim();
    let ok = !trimmed.is_empty()
        && trimmed.chars().count() <= 80
        && !trimmed.starts_with('.')
        && is_portable_name(trimmed)
        && trimmed
            .chars()
            .all(|c| c.is_alphanumeric() || matches!(c, ' ' | '_' | '-' | '.'));
    if ok {
        Ok(trimmed)
    } else {
        Err(AppError::InvalidName(name.to_string()))
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSummary {
    name: String,
    root: String,
    modified_ms: Option<u64>,
}

pub(crate) fn summary(root: &Path) -> ProjectSummary {
    let modified_ms = std::fs::metadata(root)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64);
    ProjectSummary {
        name: root
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default(),
        root: root.to_string_lossy().into_owned(),
        modified_ms,
    }
}

#[derive(Serialize)]
pub struct FileNode {
    name: String,
    path: String,
    kind: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    children: Option<Vec<FileNode>>,
}

fn walk(root: &Path, dir: &Path, budget: &mut usize) -> AppResult<Vec<FileNode>> {
    let mut entries: Vec<_> = std::fs::read_dir(dir)?.filter_map(Result::ok).collect();
    entries.sort_by_key(|e| (!e.path().is_dir(), e.file_name().to_ascii_lowercase()));
    let mut nodes = Vec::new();
    for entry in entries {
        if *budget == 0 {
            break;
        }
        *budget -= 1;
        let name = entry.file_name().to_string_lossy().into_owned();
        let path = entry.path();
        let rel = path
            .strip_prefix(root)
            .map(|p| p.to_string_lossy().replace('\\', "/"))
            .unwrap_or_else(|_| name.clone());
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if file_type.is_symlink() {
            continue; // evita sair da raiz por links simbólicos
        }
        if file_type.is_dir() {
            if SKIPPED_DIRS.contains(&name.as_str()) {
                continue;
            }
            let children = walk(root, &path, budget).unwrap_or_default();
            nodes.push(FileNode {
                name,
                path: rel,
                kind: "dir",
                children: Some(children),
            });
        } else {
            nodes.push(FileNode {
                name,
                path: rel,
                kind: "file",
                children: None,
            });
        }
    }
    Ok(nodes)
}

/// Pasta de projetos: Documentos/CapivaTeX, ou `CAPIVATEX_PROJECTS_DIR` (usado nos testes E2E).
pub(crate) fn projects_dir(app: &AppHandle) -> AppResult<PathBuf> {
    if let Some(dir) = std::env::var_os("CAPIVATEX_PROJECTS_DIR") {
        let dir = PathBuf::from(dir);
        std::fs::create_dir_all(&dir)?;
        return Ok(dir);
    }
    let docs = app
        .path()
        .document_dir()
        .map_err(|e| AppError::Other(format!("Pasta Documentos indisponível: {e}")))?;
    let dir = docs.join("CapivaTeX");
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

#[tauri::command(async)]
pub fn list_projects(app: AppHandle, roots: State<'_, Roots>) -> AppResult<Vec<ProjectSummary>> {
    let dir = projects_dir(&app)?;
    let mut out = Vec::new();
    for entry in std::fs::read_dir(&dir)?.filter_map(Result::ok) {
        let hidden = entry.file_name().to_string_lossy().starts_with('.');
        if !hidden && entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
            // Uma pasta inacessível não deve esconder as demais.
            if let Ok(root) = roots.register(&entry.path()) {
                out.push(summary(&root));
            }
        }
    }
    out.sort_by_key(|p| std::cmp::Reverse(p.modified_ms));
    Ok(out)
}

/// Arquivo inicial de um projeto (vindo de um modelo da interface).
#[derive(serde::Deserialize)]
pub struct NewFile {
    pub path: String,
    pub content: String,
}

const MAX_TEMPLATE_FILES: usize = 200;
const MAX_TEMPLATE_BYTES: usize = 5 * 1024 * 1024;

/// Cria a pasta de um novo projeto em Documentos/CapivaTeX. Falha se o nome já existir.
pub(crate) fn new_project_dir(app: &AppHandle, name: &str) -> AppResult<PathBuf> {
    let name = validate_project_name(name)?;
    let root = projects_dir(app)?.join(name);
    std::fs::create_dir(&root).map_err(|e| match e.kind() {
        std::io::ErrorKind::AlreadyExists => {
            AppError::Other(format!("Já existe um projeto chamado \"{name}\"."))
        }
        _ => e.into(),
    })?;
    canonical(&root)
}

/// Grava os arquivos iniciais validando cada caminho; usado por modelos.
pub(crate) fn write_initial_files(root: &Path, files: &[NewFile]) -> AppResult<()> {
    let total: usize = files.iter().map(|f| f.content.len()).sum();
    if files.len() > MAX_TEMPLATE_FILES || total > MAX_TEMPLATE_BYTES {
        return Err(AppError::Other("Modelo grande demais.".into()));
    }
    for file in files {
        let (parent, path) = prepare_write(root, &file.path)?;
        atomic_write(&parent, &path, file.content.as_bytes())?;
    }
    Ok(())
}

#[tauri::command(async)]
pub fn create_project(
    app: AppHandle,
    roots: State<'_, Roots>,
    name: String,
    files: Option<Vec<NewFile>>,
) -> AppResult<ProjectSummary> {
    let root = new_project_dir(&app, &name)?;
    let files = files.unwrap_or_else(|| {
        template::sample_files()
            .iter()
            .map(|(p, c)| NewFile {
                path: (*p).into(),
                content: (*c).into(),
            })
            .collect()
    });
    if let Err(err) = write_initial_files(&root, &files) {
        let _ = std::fs::remove_dir_all(&root); // não deixa projeto pela metade
        return Err(err);
    }
    let root = roots.register(&root)?;
    Ok(summary(&root))
}

/// Abre o seletor nativo de pasta. O caminho nunca vem da interface: só o usuário,
/// pelo diálogo do sistema, pode registrar uma nova raiz de projeto.
#[tauri::command]
pub async fn pick_project_folder(
    app: AppHandle,
    roots: State<'_, Roots>,
) -> AppResult<Option<ProjectSummary>> {
    #[cfg(target_os = "android")]
    {
        let _ = (&app, &roots);
        Err(AppError::Other(
            "Escolher pasta não é suportado no Android; os projetos ficam no app.".into(),
        ))
    }
    #[cfg(not(target_os = "android"))]
    {
        let Some(picked) = app.dialog().file().blocking_pick_folder() else {
            return Ok(None);
        };
        let path = picked
            .into_path()
            .map_err(|e| AppError::Other(format!("Pasta inválida: {e}")))?;
        let root = roots.register(&path)?;
        Ok(Some(summary(&root)))
    }
}

#[tauri::command(async)]
pub fn list_tree(roots: State<'_, Roots>, root: String) -> AppResult<Vec<FileNode>> {
    let root = roots.check_root(&root)?;
    let mut budget = MAX_TREE_ENTRIES;
    walk(&root, &root, &mut budget)
}

#[tauri::command(async)]
pub fn read_text(roots: State<'_, Roots>, root: String, rel_path: String) -> AppResult<String> {
    let root = roots.check_root(&root)?;
    let path = canonical(&join_relative(&root, &rel_path)?)?;
    if !path.starts_with(&root) {
        return Err(AppError::PathNotAllowed(rel_path));
    }
    decode_utf8(std::fs::read(&path)?, &rel_path)
}

/// Decodifica UTF-8 estrito: um arquivo Latin-1 decodificado com perdas seria corrompido no
/// próximo salvamento automático, então preferimos recusar e explicar.
fn decode_utf8(bytes: Vec<u8>, rel_path: &str) -> AppResult<String> {
    let bytes = bytes
        .strip_prefix(b"\xEF\xBB\xBF")
        .map(<[u8]>::to_vec)
        .unwrap_or(bytes);
    String::from_utf8(bytes).map_err(|_| {
        AppError::Other(format!(
            "\"{rel_path}\" não está em UTF-8 (provavelmente Latin-1/Windows-1252). Para não corromper o \
             arquivo, ele não foi aberto. Converta-o para UTF-8 (e troque \\usepackage[latin1]{{inputenc}} \
             por [utf8]) e tente de novo."
        ))
    })
}

#[tauri::command(async)]
pub fn write_text(
    roots: State<'_, Roots>,
    root: String,
    rel_path: String,
    content: String,
) -> AppResult<()> {
    let root = roots.check_root(&root)?;
    let (parent, path) = prepare_write(&root, &rel_path)?;
    atomic_write(&parent, &path, content.as_bytes())
}

/// Resolve um destino de escrita dentro da raiz, criando as pastas intermediárias.
/// Devolve (pasta pai canônica, caminho final). O ancestral existente é verificado
/// ANTES de criar pastas, pois um link simbólico poderia apontar para fora da raiz.
pub(crate) fn prepare_write(root: &Path, rel_path: &str) -> AppResult<(PathBuf, PathBuf)> {
    let path = join_relative(root, rel_path)?;
    let parent = path
        .parent()
        .ok_or_else(|| AppError::PathNotAllowed(rel_path.to_string()))?;
    let existing = parent.ancestors().find(|a| a.exists()).unwrap_or(root);
    if !canonical(existing)?.starts_with(root) {
        return Err(AppError::PathNotAllowed(rel_path.to_string()));
    }
    std::fs::create_dir_all(parent)?;
    let parent = canonical(parent)?;
    if !parent.starts_with(root) {
        return Err(AppError::PathNotAllowed(rel_path.to_string()));
    }
    let name = path
        .file_name()
        .ok_or_else(|| AppError::PathNotAllowed(rel_path.to_string()))?;
    let path = parent.join(name);
    Ok((parent, path))
}

/// Resolve um caminho EXISTENTE dentro da raiz (canônico), recusando a própria raiz.
pub(crate) fn existing_inside(root: &Path, rel_path: &str) -> AppResult<PathBuf> {
    let path = join_relative(root, rel_path)?;
    // symlink_metadata: não segue links; um link é tratado como arquivo comum da raiz.
    std::fs::symlink_metadata(&path)?;
    let parent = canonical(path.parent().unwrap_or(root))?;
    let resolved = parent.join(path.file_name().unwrap_or_default());
    if !parent.starts_with(root) || resolved == root {
        return Err(AppError::PathNotAllowed(rel_path.to_string()));
    }
    Ok(resolved)
}

/// Escrita atômica: temporário exclusivo + rename, para não corromper em caso de queda.
pub(crate) fn atomic_write(dir: &Path, path: &Path, bytes: &[u8]) -> AppResult<()> {
    use std::io::Write;
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let n = TMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let tmp = dir.join(format!(".{name}.{}.{n}.capivatex-tmp", std::process::id()));
    let result = (|| {
        // create_new: falha se já existir (não segue um link pré-plantado).
        let mut file = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        std::fs::rename(&tmp, path)
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    Ok(result?)
}

#[tauri::command(async)]
pub fn read_binary(roots: State<'_, Roots>, path: String) -> AppResult<tauri::ipc::Response> {
    let path = roots.check_absolute(&path)?;
    Ok(tauri::ipc::Response::new(std::fs::read(path)?))
}

// ---------- Lixeira de projetos (30 dias) ----------
//
// Projeto apagado vai para `Documentos/CapivaTeX/.lixeira/<instante em ms>/<nome>`. A interface
// restaura ou apaga de vez; o que passa de 30 dias a interface apaga ao abrir a lixeira.

const TRASH_DIR: &str = ".lixeira";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrashedProject {
    id: String,
    name: String,
    deleted_ms: u64,
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// `id` tem a forma "<instante>/<nome>": só dígitos e um nome de projeto válido.
fn trash_entry(projects: &Path, id: &str) -> AppResult<PathBuf> {
    let (stamp, name) = id
        .split_once('/')
        .ok_or_else(|| AppError::PathNotAllowed(id.to_string()))?;
    if stamp.is_empty() || !stamp.bytes().all(|b| b.is_ascii_digit()) {
        return Err(AppError::PathNotAllowed(id.to_string()));
    }
    validate_project_name(name).map_err(|_| AppError::PathNotAllowed(id.to_string()))?;
    Ok(projects.join(TRASH_DIR).join(stamp).join(name))
}

pub(crate) fn trash_move(projects: &Path, root: &Path) -> AppResult<()> {
    let projects = canonical(projects)?;
    let root = canonical(root)?;
    if root.parent() != Some(projects.as_path()) {
        return Err(AppError::Other(
            "Só projetos da pasta do CapivaTeX vão para a lixeira; esta pasta fica onde está."
                .into(),
        ));
    }
    let name = root
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    validate_project_name(&name)?;
    let dest_dir = projects.join(TRASH_DIR).join(now_ms().to_string());
    std::fs::create_dir_all(&dest_dir)?;
    std::fs::rename(&root, dest_dir.join(&name))?;
    Ok(())
}

pub(crate) fn trash_list(projects: &Path) -> Vec<TrashedProject> {
    let mut out = Vec::new();
    let Ok(stamps) = std::fs::read_dir(projects.join(TRASH_DIR)) else {
        return out;
    };
    for stamp in stamps.filter_map(Result::ok) {
        let Ok(deleted_ms) = stamp.file_name().to_string_lossy().parse::<u64>() else {
            continue;
        };
        let Ok(items) = std::fs::read_dir(stamp.path()) else {
            continue;
        };
        for item in items.filter_map(Result::ok) {
            if item.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                let name = item.file_name().to_string_lossy().into_owned();
                out.push(TrashedProject {
                    id: format!("{deleted_ms}/{name}"),
                    name,
                    deleted_ms,
                });
            }
        }
    }
    out.sort_by_key(|p| std::cmp::Reverse(p.deleted_ms));
    out
}

/// Devolve o projeto à pasta do CapivaTeX; nome em uso ganha " (restaurado)".
pub(crate) fn trash_restore(projects: &Path, id: &str) -> AppResult<PathBuf> {
    let src = trash_entry(projects, id)?;
    if !src.is_dir() {
        return Err(AppError::Other(
            "Esse projeto não está mais na lixeira.".into(),
        ));
    }
    let original =
        validate_project_name(id.split_once('/').map(|x| x.1).unwrap_or(""))?.to_string();
    let mut name = original.clone();
    let mut n = 1;
    while projects.join(&name).exists() {
        name = if n == 1 {
            format!("{original} (restaurado)")
        } else {
            format!("{original} (restaurado {n})")
        };
        n += 1;
    }
    let dest = projects.join(&name);
    std::fs::rename(&src, &dest)?;
    if let Some(stamp_dir) = src.parent() {
        let _ = std::fs::remove_dir(stamp_dir); // só some se estiver vazia
    }
    Ok(dest)
}

pub(crate) fn trash_purge(projects: &Path, id: &str) -> AppResult<()> {
    let src = trash_entry(projects, id)?;
    if src.is_dir() {
        std::fs::remove_dir_all(&src)?;
    }
    if let Some(stamp_dir) = src.parent() {
        let _ = std::fs::remove_dir(stamp_dir);
    }
    Ok(())
}

#[tauri::command(async)]
pub fn trash_project(app: AppHandle, roots: State<'_, Roots>, root: String) -> AppResult<()> {
    let root = roots.check_root(&root)?;
    trash_move(&projects_dir(&app)?, &root)
}

#[tauri::command(async)]
pub fn list_trash(app: AppHandle) -> AppResult<Vec<TrashedProject>> {
    Ok(trash_list(&projects_dir(&app)?))
}

#[tauri::command(async)]
pub fn restore_project(
    app: AppHandle,
    roots: State<'_, Roots>,
    id: String,
) -> AppResult<ProjectSummary> {
    let dest = trash_restore(&projects_dir(&app)?, &id)?;
    let root = roots.register(&dest)?;
    Ok(summary(&root))
}

#[tauri::command(async)]
pub fn purge_trashed(app: AppHandle, id: String) -> AppResult<()> {
    trash_purge(&projects_dir(&app)?, &id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn non_utf8_text_is_refused_instead_of_corrupted() {
        assert_eq!(
            decode_utf8("ação".as_bytes().to_vec(), "a.tex").unwrap(),
            "ação"
        );
        assert_eq!(
            decode_utf8(b"\xEF\xBB\xBFx".to_vec(), "a.tex").unwrap(),
            "x"
        );
        let err = decode_utf8(b"a\xE7\xE3o".to_vec(), "a.tex")
            .unwrap_err()
            .to_string();
        assert!(err.contains("UTF-8"), "{err}");
    }

    #[test]
    fn project_names_are_counted_in_characters_and_portable() {
        assert!(validate_project_name(&"ç".repeat(80)).is_ok());
        assert!(validate_project_name(&"a".repeat(81)).is_err());
        assert!(validate_project_name("CON").is_err());
        assert!(validate_project_name("proj.").is_err());
    }

    #[test]
    fn join_relative_rejects_traversal_and_absolute_paths() {
        let root = Path::new("/proj");
        assert!(join_relative(root, "../etc/passwd").is_err());
        assert!(join_relative(root, "a/../../b").is_err());
        assert!(join_relative(root, "").is_err());
        #[cfg(windows)]
        assert!(join_relative(root, "C:\\Windows\\x").is_err());
        #[cfg(not(windows))]
        assert!(join_relative(root, "/etc/passwd").is_err());
        assert_eq!(
            join_relative(root, "chapters/intro.tex").unwrap(),
            root.join("chapters/intro.tex")
        );
    }

    #[test]
    fn project_names_are_validated() {
        assert!(validate_project_name("Minha Tese 2026").is_ok());
        assert!(validate_project_name("..").is_err());
        assert!(validate_project_name("a/b").is_err());
        assert!(validate_project_name("a\\b").is_err());
        assert!(validate_project_name(".hidden").is_err());
        assert!(validate_project_name("   ").is_err());
    }

    #[test]
    fn roots_only_allow_registered_paths() {
        let dir = tempfile::tempdir().unwrap();
        let inner = dir.path().join("p");
        std::fs::create_dir(&inner).unwrap();
        std::fs::write(inner.join("main.tex"), "x").unwrap();
        let roots = Roots::default();
        assert!(roots.check_root(inner.to_str().unwrap()).is_err());
        roots.register(&inner).unwrap();
        assert!(roots.check_root(inner.to_str().unwrap()).is_ok());
        assert!(roots
            .check_absolute(inner.join("main.tex").to_str().unwrap())
            .is_ok());
        assert!(roots.check_absolute(dir.path().to_str().unwrap()).is_err());
    }

    #[test]
    fn atomic_write_replaces_content_and_leaves_no_temp_files() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("main.tex");
        std::fs::write(&file, "old").unwrap();
        atomic_write(dir.path(), &file, b"new").unwrap();
        atomic_write(dir.path(), &file, b"newer").unwrap();
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "newer");
        let names: Vec<_> = std::fs::read_dir(dir.path())
            .unwrap()
            .map(|e| e.unwrap().file_name())
            .collect();
        assert_eq!(names, ["main.tex"]);
    }

    #[test]
    fn walk_skips_build_dirs_and_sorts_dirs_first() {
        let dir = tempfile::tempdir().unwrap();
        let root = dunce::canonicalize(dir.path()).unwrap();
        std::fs::create_dir_all(root.join(".capivatex/build")).unwrap();
        std::fs::create_dir_all(root.join("figs")).unwrap();
        std::fs::write(root.join("figs/a.png"), "").unwrap();
        std::fs::write(root.join("main.tex"), "").unwrap();
        let mut budget = 100;
        let tree = walk(&root, &root, &mut budget).unwrap();
        let names: Vec<_> = tree.iter().map(|n| n.name.as_str()).collect();
        assert_eq!(names, ["figs", "main.tex"]);
        assert_eq!(tree[0].children.as_ref().unwrap()[0].path, "figs/a.png");
    }

    #[test]
    fn trash_round_trip_keeps_files_and_renames_on_conflict() {
        let dir = tempfile::tempdir().unwrap();
        let projects = dir.path();
        let proj = projects.join("Tese");
        std::fs::create_dir(&proj).unwrap();
        std::fs::write(proj.join("main.tex"), "x").unwrap();

        trash_move(projects, &proj).unwrap();
        assert!(!proj.exists());
        let listed = trash_list(projects);
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].name, "Tese");

        // Outro projeto com o mesmo nome ocupa o lugar: a restauração ganha sufixo.
        std::fs::create_dir(&proj).unwrap();
        let back = trash_restore(projects, &listed[0].id).unwrap();
        assert!(back.ends_with("Tese (restaurado)"));
        assert_eq!(std::fs::read_to_string(back.join("main.tex")).unwrap(), "x");
        assert!(trash_list(projects).is_empty());
    }

    #[test]
    fn trash_purge_and_ids_are_validated() {
        let dir = tempfile::tempdir().unwrap();
        let projects = dir.path();
        let proj = projects.join("A");
        std::fs::create_dir(&proj).unwrap();
        trash_move(projects, &proj).unwrap();
        let id = trash_list(projects)[0].id.clone();
        trash_purge(projects, &id).unwrap();
        assert!(trash_list(projects).is_empty());
        for bad in ["../x", "1/../x", "abc/A", "1/a/b", "", "1/"] {
            assert!(trash_entry(projects, bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn folders_outside_the_projects_dir_are_not_trashed() {
        let a = tempfile::tempdir().unwrap();
        let b = tempfile::tempdir().unwrap();
        let outside = b.path().join("Fora");
        std::fs::create_dir(&outside).unwrap();
        assert!(trash_move(a.path(), &outside).is_err());
        assert!(outside.exists());
    }
}
