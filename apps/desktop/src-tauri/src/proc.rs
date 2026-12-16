//! Utilidades para iniciar processos externos sem abrir janelas de console no Windows.
use tokio::process::Command;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub fn command(program: impl AsRef<std::ffi::OsStr>) -> Command {
    let mut cmd = Command::new(program);
    cmd.kill_on_drop(true);
    // Motores e auxiliares (bibtex, kpsewhich) chamam uns aos outros pelo nome.
    if let Some(path) = crate::tinytex::path_with_bin() {
        cmd.env("PATH", path);
    }
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}
