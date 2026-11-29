// Cadence desktop: the score page in a native window, plus reading files the
// user drops on it and a global shortcut that scores the clipboard. Closing the
// window hides it; the app stays in the tray so the shortcut keeps working.
// Scoring stays in the page's JavaScript detector.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{Emitter, Manager, WindowEvent};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

// Same ceiling as MAX_INPUT_BYTES in deslop.mjs.
const MAX_BYTES: u64 = 5 * 1024 * 1024;

#[tauri::command]
fn read_text(path: String) -> Result<String, String> {
    let size = fs::metadata(&path).map_err(|e| e.to_string())?.len();
    if size > MAX_BYTES {
        return Err("File is larger than 5 MiB.".into());
    }
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    String::from_utf8(bytes).map_err(|_| "Not a UTF-8 text file.".into())
}

// Cmd+Shift+. on macOS, Ctrl+Shift+. elsewhere: bring Cadence forward and
// score whatever text is on the clipboard.
fn score_clipboard_shortcut() -> Shortcut {
    let primary = if cfg!(target_os = "macos") { Modifiers::SUPER } else { Modifiers::CONTROL };
    Shortcut::new(Some(primary | Modifiers::SHIFT), Code::Period)
}

fn show_window(app: &tauri::AppHandle) -> Option<tauri::WebviewWindow> {
    let window = app.get_webview_window("main")?;
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
    Some(window)
}

fn score_clipboard(app: &tauri::AppHandle) {
    let Ok(text) = app.clipboard().read_text() else { return };
    if let Some(window) = show_window(app) {
        let _ = window.emit("score-text", text);
    }
}

// Tray (menu bar) icon with the three things you can do while the window is hidden.
fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "Show Cadence", true, None::<&str>)?;
    let score = MenuItem::with_id(app, "score", "Score Clipboard", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Cadence", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &score, &quit])?;
    let mut tray = TrayIconBuilder::new().menu(&menu).tooltip("Cadence");
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.on_menu_event(|app, event| match event.id.as_ref() {
        "show" => { show_window(app); }
        "score" => score_clipboard(app),
        "quit" => app.exit(0),
        _ => {}
    })
    .build(app)?;
    Ok(())
}

fn main() {
    let shortcut = score_clipboard_shortcut();
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, pressed, event| {
                    if pressed == &shortcut && event.state() == ShortcutState::Pressed {
                        score_clipboard(app);
                    }
                })
                .build(),
        )
        .setup(|app| {
            // Another app may own the shortcut; Cadence still works without it.
            if let Err(err) = app.global_shortcut().register(score_clipboard_shortcut()) {
                eprintln!("Cadence: could not register the clipboard shortcut: {err}");
            }
            build_tray(app)?;
            Ok(())
        })
        // Closing the window hides it. Quit from the tray menu (or Cmd+Q).
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![read_text])
        .build(tauri::generate_context!())
        .expect("error while building Cadence")
        .run(|_app, _event| {
            // Clicking the Dock icon brings the hidden window back.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                show_window(_app);
            }
        });
}
