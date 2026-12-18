//! No macOS, aplicativos abertos pelo Finder/Dock não herdam o PATH do terminal, então o TeX
//! instalado (MacTeX/BasicTeX em /Library/TeX/texbin, Homebrew) não seria encontrado.

use std::ffi::OsString;
use std::path::PathBuf;

/// Pastas onde o macOS costuma ter TeX, latexmk, perl e o Homebrew.
pub const MACOS_TEX_DIRS: &[&str] = &[
    "/Library/TeX/texbin",
    "/usr/texbin",
    "/opt/homebrew/bin",
    "/usr/local/bin",
];

/// `current` com as pastas de `extra` que existem e ainda não estão nele, ao final (o que o
/// usuário já tem no PATH continua com prioridade).
pub fn augmented_path(
    current: &OsString,
    extra: &[&str],
    exists: impl Fn(&PathBuf) -> bool,
) -> OsString {
    let mut dirs: Vec<PathBuf> = std::env::split_paths(current)
        .filter(|d| !d.as_os_str().is_empty())
        .collect();
    for dir in extra {
        let dir = PathBuf::from(dir);
        if exists(&dir) && !dirs.contains(&dir) {
            dirs.push(dir);
        }
    }
    std::env::join_paths(dirs).unwrap_or_else(|_| current.clone())
}

/// Chamado no início do programa, antes de qualquer outra thread.
pub fn fix_path_for_gui_apps() {
    #[cfg(target_os = "macos")]
    {
        let current = std::env::var_os("PATH").unwrap_or_default();
        let fixed = augmented_path(&current, MACOS_TEX_DIRS, |p| p.is_dir());
        std::env::set_var("PATH", fixed);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dirs(p: &OsString) -> Vec<String> {
        std::env::split_paths(p)
            .map(|d| d.to_string_lossy().into_owned())
            .collect()
    }

    #[test]
    fn appends_only_existing_missing_dirs_keeping_user_order() {
        let current = std::env::join_paths(["/usr/bin", "/opt/homebrew/bin"]).unwrap();
        let out = augmented_path(&current, MACOS_TEX_DIRS, |p| {
            p.to_string_lossy() != "/usr/texbin"
        });
        assert_eq!(
            dirs(&out),
            [
                "/usr/bin",
                "/opt/homebrew/bin",
                "/Library/TeX/texbin",
                "/usr/local/bin"
            ]
        );
    }

    #[test]
    fn empty_path_gets_the_existing_dirs() {
        let out = augmented_path(&OsString::new(), &["/Library/TeX/texbin"], |_| true);
        assert_eq!(dirs(&out), ["/Library/TeX/texbin"]);
    }
}
