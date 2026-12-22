mod atualizar;
mod compile;
mod engines;
mod envpath;
mod error;
mod export;
mod fsops;
mod oauth;
mod packages;
mod ponte;
mod proc;
mod project;
mod rawfs;
mod template;
mod tinytex;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    envpath::fix_path_for_gui_apps();
    let ponte_estado = ponte::Estado::default();
    let ponte_setup = ponte_estado.clone();
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_opener::init());
    // Atualizador oficial do Tauri: confere a assinatura (minisign) de cada atualização.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    builder
        .setup(move |app| {
            tinytex::init(app.handle());
            ponte::iniciar(app.handle(), ponte_setup.clone());
            Ok(())
        })
        .manage(oauth::OAuthListener::default())
        .manage(ponte_estado)
        .manage(project::Roots::default())
        .manage(compile::CompileLock::default())
        .invoke_handler(tauri::generate_handler![
            project::list_projects,
            project::create_project,
            project::pick_project_folder,
            project::trash_project,
            project::list_trash,
            project::restore_project,
            project::purge_trashed,
            project::list_tree,
            project::read_text,
            project::write_text,
            project::read_binary,
            engines::detect_engines,
            tinytex::tinytex_status,
            tinytex::tinytex_install,
            tinytex::tinytex_remove,
            compile::compile,
            fsops::create_file,
            fsops::create_dir,
            fsops::rename_path,
            fsops::delete_path,
            fsops::write_binary,
            fsops::import_zip,
            packages::package_manager,
            packages::list_packages,
            packages::install_package,
            packages::remove_package,
            packages::find_package_for_file,
            export::save_file,
            ponte::ponte_publicar,
            atualizar::check_update,
            atualizar::install_update,
            atualizar::install_signed_update,
            atualizar::open_brumare,
            oauth::oauth_bind,
            oauth::oauth_wait,
            rawfs::raw_stat,
            rawfs::raw_readdir,
            rawfs::raw_read,
            rawfs::raw_write,
            rawfs::raw_mkdir,
            rawfs::raw_remove,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o CapivaTeX");
}
