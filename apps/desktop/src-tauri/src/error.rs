use serde::{Serialize, Serializer};

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("Erro de E/S: {0}")]
    Io(#[from] std::io::Error),
    #[error("Caminho fora de um projeto aberto: {0}")]
    PathNotAllowed(String),
    #[error("Nome inválido: {0}")]
    InvalidName(String),
    #[error("Motor indisponível: {0}")]
    EngineUnavailable(String),
    #[error("{0}")]
    Other(String),
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

pub type AppResult<T> = Result<T, AppError>;
