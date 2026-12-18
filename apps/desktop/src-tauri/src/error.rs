use serde::Serialize;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum StudioError {
    #[error("Path security violation: {0}")]
    PathViolation(String),

    #[error("Validation error: {0}")]
    Validation(String),

    #[error("Project not found: {0}")]
    ProjectNotFound(String),

    #[error("Project already exists at: {0}")]
    ProjectAlreadyExists(String),

    #[error("Database error: {0}")]
    Database(String),

    #[error("Filesystem I/O error: {0}")]
    Io(String),

    #[error("Serialization error: {0}")]
    Serialization(String),
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioErrorPayload {
    pub code: &'static str,
    pub message: String,
    pub recoverable: bool,
}

impl StudioError {
    pub fn code(&self) -> &'static str {
        match self {
            StudioError::PathViolation(_) => "PATH_VIOLATION",
            StudioError::Validation(_) => "VALIDATION_ERROR",
            StudioError::ProjectNotFound(_) => "PROJECT_NOT_FOUND",
            StudioError::ProjectAlreadyExists(_) => "PROJECT_ALREADY_EXISTS",
            StudioError::Database(_) => "DATABASE_ERROR",
            StudioError::Io(_) => "IO_ERROR",
            StudioError::Serialization(_) => "SERIALIZATION_ERROR",
        }
    }

    pub fn to_payload(&self) -> StudioErrorPayload {
        StudioErrorPayload {
            code: self.code(),
            message: self.to_string(),
            recoverable: !matches!(self, StudioError::Database(_)),
        }
    }
}

impl Serialize for StudioError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        self.to_payload().serialize(serializer)
    }
}

impl From<std::io::Error> for StudioError {
    fn from(err: std::io::Error) -> Self {
        StudioError::Io(err.to_string())
    }
}

impl From<serde_json::Error> for StudioError {
    fn from(err: serde_json::Error) -> Self {
        StudioError::Serialization(err.to_string())
    }
}

impl From<rusqlite::Error> for StudioError {
    fn from(err: rusqlite::Error) -> Self {
        StudioError::Database(err.to_string())
    }
}

pub type StudioResult<T> = Result<T, StudioError>;
