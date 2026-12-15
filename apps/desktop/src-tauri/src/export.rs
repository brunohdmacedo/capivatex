//! Exportação: salva bytes (ZIP do projeto, PDF) onde o usuário escolher no diálogo nativo.
use crate::error::{AppError, AppResult};
use crate::fsops::{body, header};
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

/// Abre "Salvar como" com o nome sugerido; devolve false se o usuário cancelar.
/// O destino vem do diálogo do sistema, nunca da interface.
#[tauri::command]
pub async fn save_file(app: AppHandle, request: tauri::ipc::Request<'_>) -> AppResult<bool> {
    let name = header(&request, "x-name")?;
    let bytes = body(&request)?;
    let extension = name.rsplit_once('.').map(|(_, ext)| ext.to_string());
    let mut dialog = app.dialog().file().set_file_name(&name);
    if let Some(ext) = &extension {
        dialog = dialog.add_filter(ext.to_uppercase(), &[ext.as_str()]);
    }
    let Some(picked) = dialog.blocking_save_file() else {
        return Ok(false);
    };
    let path = picked
        .into_path()
        .map_err(|e| AppError::Other(format!("Destino inválido: {e}")))?;
    tokio::task::spawn_blocking(move || std::fs::write(path, bytes))
        .await
        .map_err(|e| AppError::Other(e.to_string()))??;
    Ok(true)
}
