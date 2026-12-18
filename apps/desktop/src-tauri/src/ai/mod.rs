use crate::error::{StudioError, StudioResult};
use crate::security::keyring_store;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::Duration;

pub const DEFAULT_GEMINI_MODEL: &str = "gemini-2.5-flash";
const GEMINI_PROVIDER_ID: &str = "google-gemini";
const STORAGE_BACKEND_LABEL: &str = "Windows Credential Manager";
const GEMINI_API_BASE_URL: &str = "https://generativelanguage.googleapis.com/v1beta/models";
const REQUEST_TIMEOUT_SECS: u64 = 45;
const MAX_MODEL_NAME_LEN: usize = 128;
const MAX_CONTEXT_CHARS: usize = 48_000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiKeyStatus {
    pub configured: bool,
    pub provider: String,
    pub model: String,
    pub storage_backend: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiAssistRequest {
    pub task_kind: String,
    pub user_prompt: String,
    pub project_json: Value,
    pub circuit_json: Value,
    pub firmware_code: String,
    pub validation_issues: Vec<Value>,
    pub compiler_output: String,
    pub model: Option<String>,
    pub user_consented_network: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiAssistResponse {
    pub explanation: String,
    pub proposed_firmware_code: Option<String>,
    pub suggested_actions: Vec<String>,
    pub model_used: String,
    pub requires_user_confirmation: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GeminiApiResponse {
    #[serde(default)]
    candidates: Vec<GeminiCandidate>,
    prompt_feedback: Option<GeminiPromptFeedback>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GeminiCandidate {
    content: Option<GeminiContent>,
    finish_reason: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GeminiContent {
    #[serde(default)]
    parts: Vec<GeminiPart>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GeminiPart {
    text: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GeminiPromptFeedback {
    block_reason: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GeminiApiErrorEnvelope {
    error: Option<GeminiApiErrorDetail>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GeminiApiErrorDetail {
    message: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GeminiStructuredPayload {
    #[serde(default)]
    explanation: Option<String>,
    #[serde(default, alias = "proposed_firmware_code")]
    proposed_firmware_code: Option<String>,
    #[serde(default, alias = "suggested_actions")]
    suggested_actions: Vec<String>,
}

/// Returns the current AI assistant configuration status without exposing any stored credential.
pub fn get_ai_status() -> StudioResult<AiKeyStatus> {
    let configured = keyring_store::has_gemini_api_key()?;
    Ok(AiKeyStatus {
        configured,
        provider: GEMINI_PROVIDER_ID.to_string(),
        model: DEFAULT_GEMINI_MODEL.to_string(),
        storage_backend: STORAGE_BACKEND_LABEL.to_string(),
    })
}

/// Validates a Gemini model identifier strictly against `^[a-zA-Z0-9._-]+$`
/// and rejects path traversal dot-sequences.
pub fn validate_model_name(model: &str) -> StudioResult<&str> {
    let trimmed = model.trim();
    if trimmed.is_empty() {
        return Err(StudioError::Validation(
            "Gemini model name cannot be empty.".into(),
        ));
    }
    if trimmed.len() > MAX_MODEL_NAME_LEN {
        return Err(StudioError::Validation(
            "Gemini model name exceeds maximum allowed length.".into(),
        ));
    }
    if trimmed == "." || trimmed == ".." || trimmed.contains("..") {
        return Err(StudioError::Validation(format!(
            "Invalid Gemini model name: '{trimmed}'."
        )));
    }
    let valid_chars = trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'));
    if !valid_chars {
        return Err(StudioError::Validation(format!(
            "Gemini model name '{trimmed}' contains invalid characters; only [a-zA-Z0-9._-] are allowed."
        )));
    }
    Ok(trimmed)
}

fn resolve_model(requested: Option<&str>) -> StudioResult<String> {
    match requested {
        Some(raw) if !raw.trim().is_empty() => Ok(validate_model_name(raw)?.to_string()),
        _ => Ok(DEFAULT_GEMINI_MODEL.to_string()),
    }
}

fn build_endpoint_url(model: &str) -> StudioResult<String> {
    let validated = validate_model_name(model)?;
    Ok(format!("{GEMINI_API_BASE_URL}/{validated}:generateContent"))
}

fn truncate_for_context(input: &str, max_chars: usize) -> String {
    if input.chars().count() <= max_chars {
        return input.to_string();
    }
    let prefix: String = input.chars().take(max_chars).collect();
    format!("{prefix}\n... [truncated]")
}

fn format_json_context(value: &Value, max_chars: usize) -> String {
    match serde_json::to_string_pretty(value) {
        Ok(text) => truncate_for_context(&text, max_chars),
        Err(_) => "{}".to_string(),
    }
}

fn build_system_prompt() -> &'static str {
    concat!(
        "You are an expert embedded systems and electronics engineering assistant inside NEXTGEN Electronics Studio.\n",
        "Strict engineering rules:\n",
        "1. Ground every diagnosis and suggestion strictly in the provided canonical projectJson, circuitJson, validationIssues, compilerOutput, and firmwareCode.\n",
        "2. Respect electrical safety and physical reality: pin numbering, GND/VCC references, current-limiting resistors, polarity, voltage levels, and MCU board capabilities.\n",
        "3. Respect honest simulation semantics (SIMULATABLE, PARTIALLY_SIMULATABLE, VISUAL_ONLY, UNSUPPORTED). Never claim uncompiled code ran or fabricate hardware/compiler behavior.\n",
        "4. Never assume changes are applied automatically; every proposed firmware edit or circuit step requires explicit engineer confirmation.\n",
        "5. Respond ONLY with a single valid JSON object (no markdown commentary outside JSON) with this exact schema:\n",
        "{\n",
        "  \"explanation\": \"Clear, concise technical explanation addressing the engineer's request\",\n",
        "  \"proposedFirmwareCode\": \"Complete updated firmware source string if code changes are warranted, or null otherwise\",\n",
        "  \"suggestedActions\": [\"Concrete actionable engineering step 1\", \"Step 2\"]\n",
        "}"
    )
}

fn build_user_context_prompt(req: &AiAssistRequest) -> String {
    let task_kind = if req.task_kind.trim().is_empty() {
        "general"
    } else {
        req.task_kind.trim()
    };
    let project_str = format_json_context(&req.project_json, MAX_CONTEXT_CHARS / 2);
    let circuit_str = format_json_context(&req.circuit_json, MAX_CONTEXT_CHARS);
    let validation_val = Value::Array(req.validation_issues.clone());
    let validation_str = format_json_context(&validation_val, MAX_CONTEXT_CHARS / 2);
    let compiler_str = truncate_for_context(req.compiler_output.trim(), MAX_CONTEXT_CHARS / 2);
    let firmware_str = truncate_for_context(&req.firmware_code, MAX_CONTEXT_CHARS);

    format!(
        "Task Kind: {task_kind}\n\n\
        Engineer Prompt:\n{user_prompt}\n\n\
        Canonical project.json:\n```json\n{project_str}\n```\n\n\
        Canonical circuit.json:\n```json\n{circuit_str}\n```\n\n\
        Electrical Validation Issues:\n```json\n{validation_str}\n```\n\n\
        Latest Compiler Output:\n```\n{compiler_str}\n```\n\n\
        Current Firmware Source:\n```cpp\n{firmware_str}\n```\n",
        user_prompt = req.user_prompt.trim(),
    )
}

fn strip_markdown_code_fence(text: &str) -> Option<&str> {
    let trimmed = text.trim();
    if !trimmed.starts_with("```") {
        return None;
    }
    let after_open = trimmed.strip_prefix("```")?;
    let first_newline = after_open.find('\n')?;
    let body_and_close = &after_open[first_newline + 1..];
    let closing_idx = body_and_close.rfind("```")?;
    Some(body_and_close[..closing_idx].trim())
}

fn extract_embedded_json_slice(text: &str) -> Option<&str> {
    let start = text.find('{')?;
    let end = text.rfind('}')?;
    if end > start {
        Some(&text[start..=end])
    } else {
        None
    }
}

fn try_parse_structured_payload(candidate: &str) -> Option<GeminiStructuredPayload> {
    let parsed: GeminiStructuredPayload = serde_json::from_str(candidate).ok()?;
    let has_explanation = parsed
        .explanation
        .as_deref()
        .is_some_and(|s| !s.trim().is_empty());
    let has_code = parsed
        .proposed_firmware_code
        .as_deref()
        .is_some_and(|s| !s.trim().is_empty());
    let has_actions = parsed.suggested_actions.iter().any(|s| !s.trim().is_empty());

    if has_explanation || has_code || has_actions {
        Some(parsed)
    } else {
        None
    }
}

/// Parses Gemini's text output into a structured `AiAssistResponse`.
/// Handles raw JSON, markdown-fenced JSON, JSON with brief surrounding prose,
/// and falls back cleanly to plain explanation text with `proposed_firmware_code: None`.
/// Always sets `requires_user_confirmation: true`.
pub(crate) fn parse_gemini_output(raw_text: &str, model_used: &str) -> AiAssistResponse {
    let trimmed = raw_text.trim();

    let parsed = try_parse_structured_payload(trimmed)
        .or_else(|| {
            strip_markdown_code_fence(trimmed).and_then(try_parse_structured_payload)
        })
        .or_else(|| {
            extract_embedded_json_slice(trimmed).and_then(try_parse_structured_payload)
        });

    if let Some(payload) = parsed {
        let explanation = payload
            .explanation
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| trimmed.to_string());

        let proposed_firmware_code = payload
            .proposed_firmware_code
            .filter(|code| !code.trim().is_empty());

        let suggested_actions = payload
            .suggested_actions
            .into_iter()
            .map(|item| item.trim().to_string())
            .filter(|item| !item.is_empty())
            .collect();

        AiAssistResponse {
            explanation,
            proposed_firmware_code,
            suggested_actions,
            model_used: model_used.to_string(),
            requires_user_confirmation: true,
        }
    } else {
        AiAssistResponse {
            explanation: trimmed.to_string(),
            proposed_firmware_code: None,
            suggested_actions: Vec::new(),
            model_used: model_used.to_string(),
            requires_user_confirmation: true,
        }
    }
}

fn extract_candidate_text(api_response: GeminiApiResponse) -> StudioResult<String> {
    if let Some(candidate) = api_response.candidates.into_iter().next() {
        let mut combined = String::new();
        if let Some(content) = candidate.content {
            for part in content.parts {
                if let Some(text) = part.text {
                    if !combined.is_empty() && !text.is_empty() {
                        combined.push('\n');
                    }
                    combined.push_str(&text);
                }
            }
        }
        if !combined.trim().is_empty() {
            return Ok(combined);
        }
        if let Some(reason) = candidate.finish_reason {
            return Err(StudioError::Io(format!(
                "Gemini API returned no text content (finishReason: {reason})."
            )));
        }
    }

    if let Some(feedback) = api_response.prompt_feedback {
        if let Some(reason) = feedback.block_reason {
            return Err(StudioError::Validation(format!(
                "Gemini API blocked the request (blockReason: {reason})."
            )));
        }
    }

    Err(StudioError::Io(
        "Gemini API returned an empty response with no candidate text.".into(),
    ))
}

/// Sends an explicit, user-consented electronics engineering assistance request to the
/// official Google Gemini Developer API using the API key stored in Windows Credential Manager.
pub async fn request_gemini_assistance(req: AiAssistRequest) -> StudioResult<AiAssistResponse> {
    if !req.user_consented_network {
        return Err(StudioError::Validation(
            "Explicit user consent is required before sending project context over the network to the Gemini API.".into(),
        ));
    }

    if req.user_prompt.trim().is_empty() {
        return Err(StudioError::Validation(
            "AI assistance prompt cannot be empty.".into(),
        ));
    }

    let model = resolve_model(req.model.as_deref())?;
    let endpoint_url = build_endpoint_url(&model)?;

    let api_key = keyring_store::read_gemini_api_key_internal()?.ok_or_else(|| {
        StudioError::Validation(
            "No Gemini API key configured in Windows Credential Manager.".into(),
        )
    })?;

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .build()
        .map_err(|err| StudioError::Io(format!("Failed to initialize HTTP client: {err}")))?;

    let request_body = json!({
        "systemInstruction": {
            "parts": [
                { "text": build_system_prompt() }
            ]
        },
        "contents": [
            {
                "role": "user",
                "parts": [
                    { "text": build_user_context_prompt(&req) }
                ]
            }
        ],
        "generationConfig": {
            "temperature": 0.2,
            "responseMimeType": "application/json"
        }
    });

    // Send API key strictly in the `x-goog-api-key` header (never in URL query parameters).
    let response = client
        .post(&endpoint_url)
        .header("x-goog-api-key", api_key)
        .json(&request_body)
        .send()
        .await
        .map_err(|err| {
            let reason = if err.is_timeout() {
                format!("Gemini API request timed out after {REQUEST_TIMEOUT_SECS}s.")
            } else if err.is_connect() {
                "Unable to connect to the Gemini API. Verify internet connectivity.".to_string()
            } else {
                format!("Gemini API network request failed: {err}")
            };
            StudioError::Io(reason)
        })?;

    let status = response.status();
    if !status.is_success() {
        let body_text = response.text().await.unwrap_or_default();
        let detail = serde_json::from_str::<GeminiApiErrorEnvelope>(&body_text)
            .ok()
            .and_then(|env| env.error)
            .and_then(|e| e.message)
            .filter(|m| !m.trim().is_empty())
            .unwrap_or_else(|| format!("HTTP status {status}"));

        if status.as_u16() == 401 || status.as_u16() == 403 {
            return Err(StudioError::Validation(format!(
                "Gemini API rejected the configured API key ({status}): {detail}"
            )));
        }

        return Err(StudioError::Io(format!(
            "Gemini API request failed ({status}): {detail}"
        )));
    }

    let api_response: GeminiApiResponse = response.json().await.map_err(|err| {
        StudioError::Serialization(format!("Failed to parse Gemini API JSON response: {err}"))
    })?;

    let raw_text = extract_candidate_text(api_response)?;
    Ok(parse_gemini_output(&raw_text, &model))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::future::Future;
    use std::pin::Pin;
    use std::task::{Context, Poll, Waker};

    fn poll_immediate<F: Future>(future: F) -> F::Output {
        let mut cx = Context::from_waker(Waker::noop());
        let mut pinned = Box::pin(future);
        match Pin::as_mut(&mut pinned).poll(&mut cx) {
            Poll::Ready(out) => out,
            Poll::Pending => panic!("Expected synchronous validation future to resolve immediately"),
        }
    }

    fn sample_request(user_consented_network: bool, model: Option<String>) -> AiAssistRequest {
        AiAssistRequest {
            task_kind: "firmware-debug".to_string(),
            user_prompt: "Why is my LED on D13 not blinking?".to_string(),
            project_json: json!({ "name": "Blink Test", "board": "arduino-uno" }),
            circuit_json: json!({ "components": [], "wires": [] }),
            firmware_code: "void setup() {} void loop() {}".to_string(),
            validation_issues: vec![json!({ "severity": "warning", "message": "Missing resistor" })],
            compiler_output: String::new(),
            model,
            user_consented_network,
        }
    }

    #[test]
    fn validates_model_names_strictly() {
        assert_eq!(
            validate_model_name("gemini-2.5-flash").ok(),
            Some("gemini-2.5-flash")
        );
        assert_eq!(
            validate_model_name("gemini-2.5-pro").ok(),
            Some("gemini-2.5-pro")
        );
        assert_eq!(
            validate_model_name("gemini_2.0-flash-001").ok(),
            Some("gemini_2.0-flash-001")
        );

        assert!(validate_model_name("").is_err());
        assert!(validate_model_name("   ").is_err());
        assert!(validate_model_name("..").is_err());
        assert!(validate_model_name("gemini..flash").is_err());
        assert!(validate_model_name("../v1/models").is_err());
        assert!(validate_model_name("gemini/2.5").is_err());
        assert!(validate_model_name("gemini-2.5?key=secret").is_err());
        assert!(validate_model_name("gemini 2.5").is_err());
        assert!(validate_model_name("gemini:generateContent").is_err());
    }

    #[test]
    fn endpoint_url_never_contains_query_string() {
        let url = build_endpoint_url("gemini-2.5-flash");
        assert!(url.is_ok());
        let url_str = url.ok().unwrap_or_default();
        assert_eq!(
            url_str,
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"
        );
        assert!(!url_str.contains('?'));
        assert!(!url_str.contains("key="));
    }

    #[test]
    fn enforces_explicit_network_consent_before_any_io() {
        let req = sample_request(false, None);
        let result = poll_immediate(request_gemini_assistance(req));
        assert!(matches!(result, Err(StudioError::Validation(_))));
    }

    #[test]
    fn rejects_empty_prompt_and_invalid_model_before_network_call() {
        let mut empty_prompt_req = sample_request(true, None);
        empty_prompt_req.user_prompt = "   ".to_string();
        assert!(matches!(
            poll_immediate(request_gemini_assistance(empty_prompt_req)),
            Err(StudioError::Validation(_))
        ));

        let bad_model_req = sample_request(true, Some("gemini/../../evil".to_string()));
        assert!(matches!(
            poll_immediate(request_gemini_assistance(bad_model_req)),
            Err(StudioError::Validation(_))
        ));
    }

    #[test]
    fn parses_plain_json_response() {
        let raw = r#"{
            "explanation": "Pin 13 was never configured as OUTPUT in setup().",
            "proposedFirmwareCode": "void setup() { pinMode(13, OUTPUT); }\nvoid loop() { digitalWrite(13, HIGH); }",
            "suggestedActions": ["Add 220 ohm series resistor to LED", "Recompile firmware"]
        }"#;

        let parsed = parse_gemini_output(raw, "gemini-2.5-flash");
        assert_eq!(
            parsed.explanation,
            "Pin 13 was never configured as OUTPUT in setup()."
        );
        assert!(parsed
            .proposed_firmware_code
            .as_deref()
            .is_some_and(|code| code.contains("pinMode(13, OUTPUT)")));
        assert_eq!(parsed.suggested_actions.len(), 2);
        assert_eq!(parsed.model_used, "gemini-2.5-flash");
        assert!(parsed.requires_user_confirmation);
    }

    #[test]
    fn parses_markdown_fenced_json_response() {
        let raw = "```json\n{\n  \"explanation\": \"Add a current-limiting resistor.\",\n  \"proposedFirmwareCode\": \"   \",\n  \"suggestedActions\": [\"Insert 220 ohm resistor\", \"  \"]\n}\n```";

        let parsed = parse_gemini_output(raw, "gemini-2.5-pro");
        assert_eq!(parsed.explanation, "Add a current-limiting resistor.");
        assert_eq!(parsed.proposed_firmware_code, None);
        assert_eq!(
            parsed.suggested_actions,
            vec!["Insert 220 ohm resistor".to_string()]
        );
        assert_eq!(parsed.model_used, "gemini-2.5-pro");
        assert!(parsed.requires_user_confirmation);
    }

    #[test]
    fn falls_back_gracefully_for_plain_text_output() {
        let raw = "Check that the LED cathode is connected to GND via a 220 ohm resistor.";
        let parsed = parse_gemini_output(raw, "gemini-2.5-flash");

        assert_eq!(parsed.explanation, raw);
        assert_eq!(parsed.proposed_firmware_code, None);
        assert!(parsed.suggested_actions.is_empty());
        assert_eq!(parsed.model_used, "gemini-2.5-flash");
        assert!(parsed.requires_user_confirmation);
    }
}
