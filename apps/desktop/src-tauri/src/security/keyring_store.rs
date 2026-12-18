use crate::error::{StudioError, StudioResult};
use keyring::{Entry, Error as KeyringError};

pub const KEYRING_SERVICE_NAME: &str = "NEXTGEN-Electronics-Studio";
pub const GEMINI_API_KEY_ENTRY: &str = "gemini-api-key";

const MAX_API_KEY_LEN: usize = 1024;

fn validate_api_key(api_key: &str) -> StudioResult<&str> {
    let trimmed = api_key.trim();
    if trimmed.is_empty() {
        return Err(StudioError::Validation(
            "Gemini API key cannot be empty or whitespace.".into(),
        ));
    }
    if trimmed.len() > MAX_API_KEY_LEN {
        return Err(StudioError::Validation(
            "Gemini API key exceeds maximum supported length.".into(),
        ));
    }
    if trimmed.chars().any(|ch| ch.is_control()) {
        return Err(StudioError::Validation(
            "Gemini API key cannot contain control or newline characters.".into(),
        ));
    }
    Ok(trimmed)
}

fn gemini_entry() -> StudioResult<Entry> {
    Entry::new(KEYRING_SERVICE_NAME, GEMINI_API_KEY_ENTRY).map_err(|err| {
        StudioError::Io(format!(
            "Failed to open Windows Credential Manager entry: {err}"
        ))
    })
}

/// Stores the optional Gemini API key exclusively in Windows Credential Manager.
/// Never logs or echoes the secret key value.
pub fn set_gemini_api_key(api_key: &str) -> StudioResult<()> {
    let valid_key = validate_api_key(api_key)?;
    let entry = gemini_entry()?;
    entry.set_password(valid_key).map_err(|err| {
        StudioError::Io(format!(
            "Failed to store Gemini API key in Windows Credential Manager: {err}"
        ))
    })
}

/// Returns `true` if a non-empty Gemini API key exists in Windows Credential Manager,
/// or `false` if no entry is present.
pub fn has_gemini_api_key() -> StudioResult<bool> {
    Ok(read_gemini_api_key_internal()?.is_some())
}

/// Removes the Gemini API key from Windows Credential Manager.
/// Idempotent when no credential entry currently exists.
pub fn delete_gemini_api_key() -> StudioResult<()> {
    let entry = gemini_entry()?;
    match entry.delete_credential() {
        Ok(()) | Err(KeyringError::NoEntry) => Ok(()),
        Err(err) => Err(StudioError::Io(format!(
            "Failed to delete Gemini API key from Windows Credential Manager: {err}"
        ))),
    }
}

/// Crate-private credential reader. The raw API key MUST NEVER cross IPC to the WebView.
pub(crate) fn read_gemini_api_key_internal() -> StudioResult<Option<String>> {
    let entry = gemini_entry()?;
    match entry.get_password() {
        Ok(secret) => {
            let trimmed = secret.trim();
            if trimmed.is_empty() {
                Ok(None)
            } else {
                Ok(Some(trimmed.to_string()))
            }
        }
        Err(KeyringError::NoEntry) => Ok(None),
        Err(err) => Err(StudioError::Io(format!(
            "Failed to read Gemini API key from Windows Credential Manager: {err}"
        ))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_empty_whitespace_and_control_char_keys() {
        assert!(validate_api_key("").is_err());
        assert!(validate_api_key("   \t  ").is_err());
        assert!(validate_api_key("AIzaSyValid\nInjected").is_err());
        assert!(validate_api_key("AIzaSyValid\r\nHeader: bad").is_err());
        assert!(validate_api_key("AIzaSyValid\0Null").is_err());
        assert!(validate_api_key(&"a".repeat(MAX_API_KEY_LEN + 1)).is_err());
    }

    #[test]
    fn accepts_and_trims_valid_api_key() {
        let parsed = validate_api_key("  AIzaSyDemoKey_12345-abc  ");
        assert!(parsed.is_ok());
        assert_eq!(parsed.ok(), Some("AIzaSyDemoKey_12345-abc"));
    }
}
