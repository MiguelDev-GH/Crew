use std::process::Command;

#[tauri::command]
fn execute_system_command(
    command: String,
    access_level: String,
    workspace: Option<String>,
    force_outside: Option<bool>,
) -> Result<String, String> {
    if access_level == "Sandboxed" {
        // Enforce tight restrictions (example: restrict commands)
        if command.contains("rm ") || command.contains("sudo ") {
            return Err("Operação bloqueada pelo Access Level (Sandboxed)".to_string());
        }
    }

    let force_outside = force_outside.unwrap_or(false);

    // Workspace Outside Detection Heuristic
    if let Some(ws) = &workspace {
        if !ws.trim().is_empty() && !force_outside {
            let is_suspicious = command.contains("../")
                || command.contains("~/")
                || command.contains("$HOME")
                || command.contains(" /")
                || command.contains("\"/")
                || command.contains("'/");

            if is_suspicious {
                return Err("OUTSIDE_WORKSPACE_ATTEMPT".to_string());
            }
        }
    }

    let mut cmd_obj = Command::new("sh");
    cmd_obj.arg("-c").arg(&command);

    if let Some(ws) = &workspace {
        if !ws.trim().is_empty() {
            cmd_obj.current_dir(ws.trim());
        }
    }

    let output = cmd_obj
        .output()
        .map_err(|e| format!("Falha ao executar comando: {}", e))?;

    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).to_string())
    } else {
        Err(String::from_utf8_lossy(&output.stderr).to_string())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![execute_system_command])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
