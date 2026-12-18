//! Redirecionamento OAuth por loopback (RFC 8252): o navegador do sistema volta para
//! `http://127.0.0.1:<porta>/callback` e o app lê o código dali. Só aceita um pedido.
use crate::error::{AppError, AppResult};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::State;

/// Quanto tempo o usuário tem para autorizar no navegador.
const WAIT: Duration = Duration::from_secs(300);

#[derive(Default)]
pub struct OAuthListener(Mutex<Option<TcpListener>>);

const PAGE: &str = "<!doctype html><meta charset=utf-8><title>CapivaTeX</title>\
<body style=\"font-family:sans-serif;text-align:center;margin-top:20vh\">\
<h2>Pronto!</h2><p>Você já pode fechar esta aba e voltar ao CapivaTeX.</p></body>";

/// Extrai a query de "GET /callback?code=...&state=... HTTP/1.1".
const MAX_REQUEST_LINE: u64 = 8192;

/// A query traz exatamente o `state` que o app gerou?
pub fn has_state(query: &str, expected: &str) -> bool {
    !expected.is_empty()
        && query
            .split('&')
            .filter_map(|pair| pair.split_once('='))
            .any(|(key, value)| key == "state" && value == expected)
}

pub fn query_of(request_line: &str) -> Option<String> {
    let mut parts = request_line.split_whitespace();
    if parts.next()? != "GET" {
        return None;
    }
    let target = parts.next()?;
    let (path, query) = target.split_once('?')?;
    (path == "/callback").then(|| query.to_string())
}

fn serve_one(listener: &TcpListener, expected_state: &str) -> AppResult<String> {
    listener.set_nonblocking(true)?;
    let deadline = Instant::now() + WAIT;
    loop {
        match listener.accept() {
            Ok((stream, _)) => {
                // Pedidos de outros processos/páginas (sem o `state` certo) são ignorados.
                if let Some(query) = handle(stream, expected_state) {
                    return Ok(query);
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                if Instant::now() > deadline {
                    return Err(AppError::Other(
                        "Tempo esgotado esperando a autorização.".into(),
                    ));
                }
                std::thread::sleep(Duration::from_millis(100));
            }
            Err(e) => return Err(e.into()),
        }
    }
}

/// Responde ao navegador; devolve a query só para o caminho certo (ignora favicon etc.).
fn handle(mut stream: TcpStream, expected_state: &str) -> Option<String> {
    stream.set_nonblocking(false).ok()?;
    stream.set_read_timeout(Some(Duration::from_secs(5))).ok()?;
    let mut line = String::new();
    // Linha de pedido limitada: ninguém prende o listener com um envio interminável.
    BufReader::new((&stream).take(MAX_REQUEST_LINE))
        .read_line(&mut line)
        .ok()?;
    let query = query_of(&line).filter(|q| has_state(q, expected_state));
    let (status, body) = if query.is_some() {
        ("200 OK", PAGE)
    } else {
        ("404 Not Found", "")
    };
    let _ = write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    query
}

/// Abre uma porta livre só em 127.0.0.1 e devolve o número.
#[tauri::command]
pub fn oauth_bind(state: State<'_, OAuthListener>) -> AppResult<u16> {
    let listener = TcpListener::bind(("127.0.0.1", 0))?;
    let port = listener.local_addr()?.port();
    *state
        .0
        .lock()
        .map_err(|_| AppError::Other("estado indisponível".into()))? = Some(listener);
    Ok(port)
}

/// Espera o redirecionamento e devolve a query (`code=...&state=...`).
#[tauri::command(async)]
pub fn oauth_wait(state: State<'_, OAuthListener>, expected_state: String) -> AppResult<String> {
    let listener = state
        .0
        .lock()
        .map_err(|_| AppError::Other("estado indisponível".into()))?
        .take()
        .ok_or_else(|| AppError::Other("Nenhuma autorização em andamento.".into()))?;
    serve_one(&listener, &expected_state)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_query_only_from_the_callback_path() {
        assert_eq!(
            query_of("GET /callback?code=a&state=b HTTP/1.1\r\n").as_deref(),
            Some("code=a&state=b")
        );
        assert_eq!(query_of("GET /favicon.ico HTTP/1.1"), None);
        assert_eq!(query_of("POST /callback?code=a HTTP/1.1"), None);
        assert_eq!(query_of("GET /outro?code=a HTTP/1.1"), None);
    }

    #[test]
    fn only_the_expected_state_is_accepted() {
        assert!(has_state("code=a&state=S", "S"));
        assert!(!has_state("code=a&state=T", "S"));
        assert!(!has_state("code=a", "S"));
        assert!(!has_state("state=", ""));
    }

    #[test]
    fn serves_one_callback_over_a_real_socket() {
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        let client = std::thread::spawn(move || {
            for target in [
                "/favicon.ico",
                "/callback?code=FALSO&state=outro",
                "/callback?code=XYZ&state=S",
            ] {
                let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
                write!(s, "GET {target} HTTP/1.1\r\nHost: x\r\n\r\n").unwrap();
                let mut out = String::new();
                std::io::Read::read_to_string(&mut s, &mut out).unwrap();
            }
        });
        assert_eq!(serve_one(&listener, "S").unwrap(), "code=XYZ&state=S");
        client.join().unwrap();
    }
}
