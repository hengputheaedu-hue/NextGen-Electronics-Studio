use crate::error::{StudioError, StudioResult};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tracing::{debug, trace, warn};
use uuid::Uuid;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const ALLOWED_CONTROL_COMMANDS: [&str; 4] = ["pause", "resume", "stop", "reset"];
const ALLOWED_INPUT_TYPES: [&str; 4] = [
    "button_press",
    "button_release",
    "potentiometer_set",
    "sensor_value",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartSimulationRequest {
    pub session_id: String,
    pub board_id: String,
    pub mcu: String,
    pub clock_hz: u64,
    pub firmware_hex_path: String,
    pub circuit_json: Value,
    pub component_defs_json: Vec<Value>,
    pub serial_baud_rate: u32,
}

struct ActiveWorker {
    child: Child,
    stdin: ChildStdin,
    session_id: String,
}

/// Manages the lifecycle and NDJSON stdio transport of the isolated Node.js
/// simulation worker process (`simulation/workers/src/index.mjs`).
pub struct SimulationSupervisor {
    active: Mutex<Option<ActiveWorker>>,
}

impl Default for SimulationSupervisor {
    fn default() -> Self {
        Self::new()
    }
}

impl SimulationSupervisor {
    pub fn new() -> Self {
        Self {
            active: Mutex::new(None),
        }
    }

    pub fn active_session_id(&self) -> Option<String> {
        self.active
            .lock()
            .ok()
            .and_then(|guard| guard.as_ref().map(|w| w.session_id.clone()))
    }

    /// Starts a fresh isolated simulation worker process for the given request.
    /// Terminates any previously active worker before spawning a new one.
    pub fn start(&self, app: AppHandle, req: StartSimulationRequest) -> StudioResult<()> {
        validate_start_request(&req)?;

        // Always stop any prior simulation session before launching a new worker.
        self.stop()?;

        let worker_script = resolve_worker_script_path()?;
        let node_binary = resolve_node_binary();

        let mut cmd = Command::new(&node_binary);
        cmd.arg("--max-old-space-size=256")
            .arg(&worker_script)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        configure_no_window(&mut cmd);

        let mut child = cmd.spawn().map_err(|e| {
            StudioError::Io(format!(
                "Failed to spawn simulation worker via '{}': {e}",
                node_binary.to_string_lossy()
            ))
        })?;

        let mut stdin = match child.stdin.take() {
            Some(s) => s,
            None => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(StudioError::Io(
                    "Simulation worker stdin pipe was not captured.".into(),
                ));
            }
        };

        let stdout = match child.stdout.take() {
            Some(s) => s,
            None => {
                drop(stdin);
                let _ = child.kill();
                let _ = child.wait();
                return Err(StudioError::Io(
                    "Simulation worker stdout pipe was not captured.".into(),
                ));
            }
        };

        let stderr = child.stderr.take();
        let session_id = req.session_id.clone();

        // Drain stderr on a dedicated background thread so the pipe never stalls the worker.
        if let Some(err_stream) = stderr {
            let err_session = session_id.clone();
            let err_app = app.clone();
            thread::spawn(move || {
                let reader = BufReader::new(err_stream);
                for line in reader.lines().map_while(Result::ok) {
                    let trimmed = line.trim();
                    if trimmed.is_empty() {
                        continue;
                    }
                    warn!(session_id = %err_session, "sim-worker stderr: {trimmed}");
                    let diag = json!({
                        "type": "diagnostic",
                        "sessionId": err_session,
                        "severity": "warning",
                        "code": "WORKER_STDERR",
                        "message": trimmed,
                    });
                    let _ = err_app.emit("sim://diagnostic", &diag);
                }
            });
        }

        // Read NDJSON events from stdout and forward them as Tauri events.
        let out_session = session_id.clone();
        thread::spawn(move || {
            let reader = BufReader::new(stdout);
            for line_res in reader.lines() {
                let Ok(line) = line_res else {
                    break;
                };
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                match serde_json::from_str::<Value>(trimmed) {
                    Ok(event) => dispatch_worker_event(&app, &out_session, &event),
                    Err(e) => {
                        warn!(
                            session_id = %out_session,
                            "Ignoring malformed NDJSON line from simulation worker: {e}"
                        );
                    }
                }
            }
            debug!(session_id = %out_session, "Simulation worker stdout reader exited");
        });

        // Send initialize followed immediately by start over NDJSON stdin.
        let init_line = serialize_initialize_command(&req)?;
        let start_line = serialize_control_command("start")?;

        if let Err(e) = write_ndjson_line(&mut stdin, &init_line)
            .and_then(|()| write_ndjson_line(&mut stdin, &start_line))
        {
            drop(stdin);
            let _ = child.kill();
            let _ = child.wait();
            return Err(e);
        }

        let mut guard = self
            .active
            .lock()
            .map_err(|_| StudioError::Io("Simulation supervisor state lock poisoned.".into()))?;
        *guard = Some(ActiveWorker {
            child,
            stdin,
            session_id,
        });

        Ok(())
    }

    /// Sends a simulation lifecycle control command (`pause`, `resume`, `stop`, `reset`).
    /// On `stop`, also cleanly terminates the active worker child process.
    pub fn send_control(&self, cmd_type: &str) -> StudioResult<()> {
        validate_control_command(cmd_type)?;

        if cmd_type == "stop" {
            return self.stop();
        }

        let line = serialize_control_command(cmd_type)?;
        self.write_to_active_worker(&line)
    }

    /// Sends raw UART RX data to the running microcontroller simulation.
    pub fn send_serial_rx(&self, data: &str) -> StudioResult<()> {
        let line = serialize_serial_rx_command(data)?;
        self.write_to_active_worker(&line)
    }

    /// Injects an interactive peripheral input event (button press/release, potentiometer, sensor).
    pub fn inject_input(
        &self,
        instance_id: &str,
        input_type: &str,
        value: Value,
    ) -> StudioResult<()> {
        let line = serialize_inject_input_command(instance_id, input_type, value)?;
        self.write_to_active_worker(&line)
    }

    /// Stops and terminates any currently active simulation worker process cleanly.
    pub fn stop(&self) -> StudioResult<()> {
        let active = {
            let mut guard = self.active.lock().map_err(|_| {
                StudioError::Io("Simulation supervisor state lock poisoned.".into())
            })?;
            guard.take()
        };

        if let Some(worker) = active {
            terminate_worker(worker);
        }
        Ok(())
    }

    fn write_to_active_worker(&self, ndjson_line: &str) -> StudioResult<()> {
        let mut guard = self
            .active
            .lock()
            .map_err(|_| StudioError::Io("Simulation supervisor state lock poisoned.".into()))?;
        let Some(worker) = guard.as_mut() else {
            return Err(StudioError::Validation(
                "No active simulation session is running.".into(),
            ));
        };
        write_ndjson_line(&mut worker.stdin, ndjson_line)
    }
}

impl Drop for SimulationSupervisor {
    fn drop(&mut self) {
        let active = self
            .active
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .take();
        if let Some(worker) = active {
            terminate_worker(worker);
        }
    }
}

fn configure_no_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    {
        let _ = cmd;
    }
}

fn terminate_worker(mut worker: ActiveWorker) {
    if let Ok(stop_line) = serialize_control_command("stop") {
        let _ = write_ndjson_line(&mut worker.stdin, &stop_line);
    }
    if let Ok(dispose_line) = serialize_dispose_command() {
        let _ = write_ndjson_line(&mut worker.stdin, &dispose_line);
    }

    // Close stdin so the worker receives EOF and can exit gracefully.
    drop(worker.stdin);

    for _ in 0..15 {
        match worker.child.try_wait() {
            Ok(Some(_)) => return,
            Ok(None) => thread::sleep(Duration::from_millis(20)),
            Err(_) => break,
        }
    }

    // Force-kill if the worker did not exit within the grace period.
    let _ = worker.child.kill();
    let _ = worker.child.wait();
}

fn write_ndjson_line(stdin: &mut ChildStdin, line: &str) -> StudioResult<()> {
    stdin.write_all(line.as_bytes())?;
    stdin.write_all(b"\n")?;
    stdin.flush()?;
    Ok(())
}

fn dispatch_worker_event(app: &AppHandle, session_id: &str, event: &Value) {
    let Some(event_type) = event.get("type").and_then(Value::as_str) else {
        debug!(session_id = %session_id, "Worker event missing 'type' field");
        return;
    };

    match event_type {
        "status" => {
            let _ = app.emit("sim://status", event);
        }
        "state_frame" => {
            let _ = app.emit("sim://state", event);
        }
        "serial_tx" => {
            let _ = app.emit("sim://serial", event);
        }
        "diagnostic" => {
            let _ = app.emit("sim://diagnostic", event);
        }
        "ack" => {
            let ok = event.get("ok").and_then(Value::as_bool).unwrap_or(true);
            if !ok {
                let err_msg = event
                    .get("error")
                    .and_then(Value::as_str)
                    .unwrap_or("Unknown simulation worker error");
                warn!(session_id = %session_id, "Worker ack error: {err_msg}");
                let diag = json!({
                    "type": "diagnostic",
                    "sessionId": session_id,
                    "severity": "error",
                    "code": "WORKER_COMMAND_REJECTED",
                    "message": err_msg,
                });
                let _ = app.emit("sim://diagnostic", &diag);
            } else {
                trace!(session_id = %session_id, "Worker ack ok");
            }
        }
        "pong" => {
            trace!(session_id = %session_id, "Worker pong received");
        }
        other => {
            debug!(session_id = %session_id, event_type = %other, "Unhandled simulation worker event");
        }
    }
}

fn resolve_node_binary() -> PathBuf {
    if let Ok(custom) = std::env::var("NEXTGEN_NODE_PATH") {
        let trimmed = custom.trim();
        if !trimmed.is_empty() && Path::new(trimmed).is_file() {
            return PathBuf::from(trimmed);
        }
    }
    PathBuf::from("node")
}

/// Resolves the path to `simulation/workers/src/index.mjs` by probing:
/// 1. `NEXTGEN_WORKER_PATH` environment variable
/// 2. Ancestors of the current executable (installed & dev builds)
/// 3. Ancestors of the current working directory
/// 4. Ancestors of compile-time `CARGO_MANIFEST_DIR`
pub fn resolve_worker_script_path() -> StudioResult<PathBuf> {
    if let Ok(env_path) = std::env::var("NEXTGEN_WORKER_PATH") {
        let candidate = PathBuf::from(env_path.trim());
        if candidate.is_file() {
            return Ok(candidate);
        }
    }

    let relative_candidates = [
        Path::new("resources").join("avr8-worker.mjs"),
        PathBuf::from("avr8-worker.mjs"),
        Path::new("simulation").join("workers").join("src").join("index.mjs"),
        Path::new("resources")
            .join("simulation")
            .join("workers")
            .join("src")
            .join("index.mjs"),
        Path::new("_up_")
            .join("simulation")
            .join("workers")
            .join("src")
            .join("index.mjs"),
    ];

    let mut search_roots = Vec::new();

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            search_roots.push(dir.to_path_buf());
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        search_roots.push(cwd);
    }
    search_roots.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")));

    for root in search_roots {
        let mut cursor: Option<&Path> = Some(root.as_path());
        for _ in 0..8 {
            let Some(dir) = cursor else {
                break;
            };
            for rel in &relative_candidates {
                let candidate = dir.join(rel);
                if candidate.is_file() {
                    return Ok(candidate);
                }
            }
            cursor = dir.parent();
        }
    }

    Err(StudioError::Io(
        "Simulation worker script 'simulation/workers/src/index.mjs' could not be located. Set NEXTGEN_WORKER_PATH or ensure workspace assets are intact."
            .into(),
    ))
}

pub fn validate_start_request(req: &StartSimulationRequest) -> StudioResult<()> {
    if req.session_id.trim().is_empty() {
        return Err(StudioError::Validation(
            "Simulation sessionId cannot be empty.".into(),
        ));
    }
    if req.board_id.trim().is_empty() {
        return Err(StudioError::Validation(
            "Simulation boardId cannot be empty.".into(),
        ));
    }
    if req.mcu.trim().is_empty() {
        return Err(StudioError::Validation(
            "Simulation mcu cannot be empty.".into(),
        ));
    }
    if req.clock_hz == 0 {
        return Err(StudioError::Validation(
            "Simulation clockHz must be greater than zero.".into(),
        ));
    }
    if req.serial_baud_rate == 0 {
        return Err(StudioError::Validation(
            "Simulation serialBaudRate must be greater than zero.".into(),
        ));
    }
    if req.firmware_hex_path.trim().is_empty() {
        return Err(StudioError::Validation(
            "Simulation firmwareHexPath cannot be empty.".into(),
        ));
    }
    if !Path::new(&req.firmware_hex_path).is_file() {
        return Err(StudioError::Validation(format!(
            "Compiled firmware HEX file does not exist: {}",
            req.firmware_hex_path
        )));
    }
    Ok(())
}

pub fn validate_control_command(cmd_type: &str) -> StudioResult<()> {
    if ALLOWED_CONTROL_COMMANDS.contains(&cmd_type) {
        Ok(())
    } else {
        Err(StudioError::Validation(format!(
            "Unsupported simulation control command '{cmd_type}'. Expected one of: pause, resume, stop, reset."
        )))
    }
}

pub fn serialize_initialize_command(req: &StartSimulationRequest) -> StudioResult<String> {
    let cmd = json!({
        "id": Uuid::now_v7().to_string(),
        "type": "initialize",
        "payload": req,
    });
    Ok(serde_json::to_string(&cmd)?)
}

pub fn serialize_control_command(cmd_type: &str) -> StudioResult<String> {
    if cmd_type != "start" {
        validate_control_command(cmd_type)?;
    }
    let cmd = json!({
        "id": Uuid::now_v7().to_string(),
        "type": cmd_type,
    });
    Ok(serde_json::to_string(&cmd)?)
}

fn serialize_dispose_command() -> StudioResult<String> {
    let cmd = json!({
        "id": Uuid::now_v7().to_string(),
        "type": "dispose",
    });
    Ok(serde_json::to_string(&cmd)?)
}

pub fn serialize_serial_rx_command(data: &str) -> StudioResult<String> {
    let cmd = json!({
        "id": Uuid::now_v7().to_string(),
        "type": "serial_rx",
        "payload": {
            "data": data,
        },
    });
    Ok(serde_json::to_string(&cmd)?)
}

pub fn serialize_inject_input_command(
    instance_id: &str,
    input_type: &str,
    value: Value,
) -> StudioResult<String> {
    if instance_id.trim().is_empty() {
        return Err(StudioError::Validation(
            "Peripheral input instanceId cannot be empty.".into(),
        ));
    }
    if !ALLOWED_INPUT_TYPES.contains(&input_type) {
        return Err(StudioError::Validation(format!(
            "Unsupported peripheral inputType '{input_type}'. Expected one of: button_press, button_release, potentiometer_set, sensor_value."
        )));
    }
    if !(value.is_boolean() || value.is_number()) {
        return Err(StudioError::Validation(
            "Peripheral input value must be a boolean or number.".into(),
        ));
    }

    let cmd = json!({
        "id": Uuid::now_v7().to_string(),
        "type": "inject_input",
        "payload": {
            "instanceId": instance_id,
            "inputType": input_type,
            "value": value,
        },
    });
    Ok(serde_json::to_string(&cmd)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_request() -> StartSimulationRequest {
        StartSimulationRequest {
            session_id: "sess-1".into(),
            board_id: "mcu.arduino.uno_r3".into(),
            mcu: "atmega328p".into(),
            clock_hz: 16_000_000,
            firmware_hex_path: "C:\\proj\\.build\\out\\sketch.ino.hex".into(),
            circuit_json: json!({ "schemaVersion": "1.0.0", "components": [], "connections": [] }),
            component_defs_json: vec![json!({ "id": "mcu.arduino.uno_r3" })],
            serial_baud_rate: 9600,
        }
    }

    #[test]
    fn serializes_initialize_command_matching_protocol_schema() {
        let req = sample_request();
        let line = serialize_initialize_command(&req).unwrap();
        assert!(!line.contains('\n'), "NDJSON command must be single-line");

        let parsed: Value = serde_json::from_str(&line).unwrap();
        assert_eq!(parsed["type"], "initialize");
        assert!(parsed["id"].as_str().is_some_and(|s| !s.is_empty()));
        assert_eq!(parsed["payload"]["sessionId"], "sess-1");
        assert_eq!(parsed["payload"]["boardId"], "mcu.arduino.uno_r3");
        assert_eq!(parsed["payload"]["mcu"], "atmega328p");
        assert_eq!(parsed["payload"]["clockHz"], 16_000_000);
        assert_eq!(parsed["payload"]["serialBaudRate"], 9600);
        assert!(parsed["payload"]["circuitJson"].is_object());
        assert!(parsed["payload"]["componentDefsJson"].is_array());
    }

    #[test]
    fn validates_and_serializes_control_commands() {
        for valid in ["pause", "resume", "stop", "reset"] {
            assert!(validate_control_command(valid).is_ok());
            let line = serialize_control_command(valid).unwrap();
            let parsed: Value = serde_json::from_str(&line).unwrap();
            assert_eq!(parsed["type"], valid);
            assert!(parsed["id"].as_str().is_some_and(|s| !s.is_empty()));
        }

        for invalid in ["", "kill", "exec", "START", "start;rm"] {
            assert!(
                validate_control_command(invalid).is_err(),
                "expected '{invalid}' to be rejected"
            );
        }
    }

    #[test]
    fn serializes_serial_rx_and_inject_input_commands() {
        let rx_line = serialize_serial_rx_command("HELLO\n").unwrap();
        assert!(!rx_line.contains('\n'));
        let rx: Value = serde_json::from_str(&rx_line).unwrap();
        assert_eq!(rx["type"], "serial_rx");
        assert_eq!(rx["payload"]["data"], "HELLO\n");

        let btn_line =
            serialize_inject_input_command("btn-1", "button_press", json!(true)).unwrap();
        let btn: Value = serde_json::from_str(&btn_line).unwrap();
        assert_eq!(btn["type"], "inject_input");
        assert_eq!(btn["payload"]["instanceId"], "btn-1");
        assert_eq!(btn["payload"]["inputType"], "button_press");
        assert_eq!(btn["payload"]["value"], true);

        let pot_line =
            serialize_inject_input_command("pot-1", "potentiometer_set", json!(0.75)).unwrap();
        let pot: Value = serde_json::from_str(&pot_line).unwrap();
        assert_eq!(pot["payload"]["value"], 0.75);

        assert!(serialize_inject_input_command("", "button_press", json!(true)).is_err());
        assert!(serialize_inject_input_command("btn-1", "invalid_type", json!(true)).is_err());
        assert!(serialize_inject_input_command("btn-1", "button_press", json!("bad")).is_err());
    }

    #[test]
    fn supervisor_rejects_control_when_no_session_active_and_stops_idempotently() {
        let supervisor = SimulationSupervisor::new();
        assert!(supervisor.active_session_id().is_none());
        assert!(supervisor.send_control("pause").is_err());
        assert!(supervisor.send_control("invalid").is_err());
        assert!(supervisor.send_serial_rx("hi").is_err());
        assert!(supervisor
            .inject_input("btn-1", "button_press", json!(true))
            .is_err());
        // Stopping when idle is a clean no-op
        assert!(supervisor.stop().is_ok());
        assert!(supervisor.send_control("stop").is_ok());
    }
}
