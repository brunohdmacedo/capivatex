//! Ponte local com o BrUMaRe: um servidor HTTP mínimo em 127.0.0.1 (só esta máquina) que recebe
//! figuras e as grava em `brumare/figure/` (imagens) e `brumare/tex/` (.tex) do projeto aberto, para `\brumare{nome}` achar o arquivo.
//!
//! Segurança: escuta só em 127.0.0.1; só responde a origens do BrUMaRe (brunohdmacedo.tech e o
//! programa instalado, em localhost); só grava imagem/PDF com nome simples dentro de
//! `brumare/figure/` e `brumare/tex/` de projetos que o próprio app publicou; corpo limitado a 40 MB.
use crate::project::Roots;
use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};

pub const PORTAS: [u16; 5] = [47831, 47832, 47833, 47834, 47835];
const MAX_CORPO: usize = 40 * 1024 * 1024;
const MAX_CABECALHO: usize = 16 * 1024;
const PASTA_FIGURA: &str = "brumare/figure";
const PASTA_TEX: &str = "brumare/tex";

/// Imagem vai para `brumare/figure/`; o `.tex` (ambiente figure que lê a imagem dali) para `brumare/tex/`.
fn pasta_de(nome: &str) -> &'static str {
    if nome.to_ascii_lowercase().ends_with(".tex") {
        PASTA_TEX
    } else {
        PASTA_FIGURA
    }
}
const EXTENSOES: [&str; 7] = ["png", "jpg", "jpeg", "svg", "pdf", "webp", "tex"];
const MAX_TEX: usize = 20_000;

/// O `.tex` enviado pelo BrUMaRe é só um ambiente figure (texto, pequeno).
fn tex_valido(corpo: &[u8]) -> bool {
    let Ok(t) = std::str::from_utf8(corpo) else {
        return false;
    };
    let t = t.trim();
    corpo.len() <= MAX_TEX && t.starts_with("\\begin{figure}") && t.ends_with("\\end{figure}")
}

#[derive(Clone)]
struct Projeto {
    nome: String,
    raiz: PathBuf,
    citados: Vec<String>,
}

#[derive(Default, Clone)]
pub struct Estado(Arc<Mutex<Vec<Projeto>>>);

#[derive(Deserialize)]
pub struct ProjetoPublicado {
    name: String,
    root: String,
    cited: Vec<String>,
}

#[derive(Serialize, Clone)]
pub struct Recebido {
    pub projeto: String,
    pub raiz: String,
    pub nome: String,
}

/// Origem permitida: sem `Origin` (programa local, como o BrUMaRe em Python), o site do autor
/// ou localhost (o BrUMaRe instalado e o modo de desenvolvimento).
pub fn origem_permitida(origem: Option<&str>) -> bool {
    let Some(o) = origem else { return true };
    if o == "https://brunohdmacedo.tech" {
        return true;
    }
    let resto = o
        .strip_prefix("http://")
        .or_else(|| o.strip_prefix("https://"));
    match resto {
        Some(h) => {
            let host = h.split(':').next().unwrap_or("");
            (host == "localhost" || host == "127.0.0.1")
                && h.split(':')
                    .nth(1)
                    .map_or(true, |p| p.chars().all(|c| c.is_ascii_digit()))
        }
        None => false,
    }
}

/// Nome de arquivo simples: letras, números, `_`, `.`, `-`; começa com letra/número; só extensões de figura.
pub fn nome_valido(nome: &str) -> bool {
    if nome.is_empty() || nome.chars().count() > 90 || nome.contains("..") {
        return false;
    }
    let mut chars = nome.chars();
    if !chars.next().is_some_and(|c| c.is_alphanumeric()) {
        return false;
    }
    if !nome
        .chars()
        .all(|c| c.is_alphanumeric() || matches!(c, '_' | '.' | '-'))
    {
        return false;
    }
    match nome.rsplit_once('.') {
        Some((_, ext)) => EXTENSOES.contains(&ext.to_ascii_lowercase().as_str()),
        None => false,
    }
}

pub struct Resposta {
    pub status: u16,
    pub json: String,
    pub recebido: Option<Recebido>,
}

fn erro(status: u16, msg: &str) -> Resposta {
    Resposta {
        status,
        json: serde_json::json!({ "ok": false, "erro": msg }).to_string(),
        recebido: None,
    }
}

fn consulta(alvo: &str, chave: &str) -> Option<String> {
    let q = alvo.split_once('?')?.1;
    q.split('&').find_map(|par| {
        let (k, v) = par.split_once('=')?;
        (k == chave).then(|| {
            percent_encoding::percent_decode_str(v)
                .decode_utf8_lossy()
                .into_owned()
        })
    })
}

/// Trata uma requisição já lida (sem rede): é o que os testes exercitam.
pub fn tratar(estado: &Estado, metodo: &str, alvo: &str, corpo: &[u8]) -> Resposta {
    let caminho = alvo.split('?').next().unwrap_or("");
    match (metodo, caminho) {
        ("GET", "/brumare/projetos") => {
            let projetos: Vec<_> = estado
                .0
                .lock()
                .expect("ponte lock")
                .iter()
                .map(|p| serde_json::json!({ "nome": p.nome, "citados": p.citados }))
                .collect();
            Resposta {
                status: 200,
                json: serde_json::json!({
                    "app": "capivatex",
                    "versao": env!("CARGO_PKG_VERSION"),
                    "projetos": projetos,
                })
                .to_string(),
                recebido: None,
            }
        }
        ("POST", "/brumare/enviar") => {
            let (Some(projeto), Some(nome)) = (consulta(alvo, "projeto"), consulta(alvo, "nome"))
            else {
                return erro(400, "faltam projeto e nome");
            };
            if !nome_valido(&nome) {
                return erro(400, "nome de arquivo inválido");
            }
            if corpo.is_empty() {
                return erro(400, "arquivo vazio");
            }
            if nome.to_ascii_lowercase().ends_with(".tex") && !tex_valido(corpo) {
                return erro(400, "o .tex deve ser só um ambiente figure");
            }
            let raiz = {
                let lista = estado.0.lock().expect("ponte lock");
                match lista.iter().find(|p| p.nome == projeto) {
                    Some(p) => p.raiz.clone(),
                    None => return erro(404, "projeto não está aberto no CapivaTeX"),
                }
            };
            let pasta = raiz.join(pasta_de(&nome));
            if let Err(e) = std::fs::create_dir_all(&pasta) {
                return erro(500, &format!("não consegui criar a pasta: {e}"));
            }
            if let Err(e) = std::fs::write(pasta.join(&nome), corpo) {
                return erro(500, &format!("não consegui gravar: {e}"));
            }
            Resposta {
                status: 200,
                json: serde_json::json!({ "ok": true, "caminho": format!("{}/{nome}", pasta_de(&nome)) })
                    .to_string(),
                recebido: Some(Recebido {
                    projeto,
                    raiz: raiz.to_string_lossy().into_owned(),
                    nome,
                }),
            }
        }
        _ => erro(404, "rota desconhecida"),
    }
}

fn texto_status(s: u16) -> &'static str {
    match s {
        200 => "OK",
        204 => "No Content",
        400 => "Bad Request",
        403 => "Forbidden",
        404 => "Not Found",
        413 => "Payload Too Large",
        _ => "Internal Server Error",
    }
}

fn responder(
    mut s: &TcpStream,
    status: u16,
    origem: Option<&str>,
    json: &str,
) -> std::io::Result<()> {
    let mut cab = format!(
        "HTTP/1.1 {status} {}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\n",
        texto_status(status),
        json.len()
    );
    if let Some(o) = origem {
        cab.push_str(&format!(
            "Access-Control-Allow-Origin: {o}\r\nVary: Origin\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: content-type\r\nAccess-Control-Allow-Private-Network: true\r\nAccess-Control-Max-Age: 600\r\n"
        ));
    }
    cab.push_str("\r\n");
    s.write_all(cab.as_bytes())?;
    s.write_all(json.as_bytes())
}

fn atender(mut s: TcpStream, estado: &Estado, ao_receber: &dyn Fn(Recebido)) {
    let _ = s.set_read_timeout(Some(Duration::from_secs(10)));
    let mut buf: Vec<u8> = Vec::new();
    let mut tmp = [0u8; 8192];
    let fim_cab = loop {
        if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            break i;
        }
        if buf.len() > MAX_CABECALHO {
            let _ = responder(
                &s,
                400,
                None,
                r#"{"ok":false,"erro":"cabeçalho grande demais"}"#,
            );
            return;
        }
        match s.read(&mut tmp) {
            Ok(0) | Err(_) => return,
            Ok(n) => buf.extend_from_slice(&tmp[..n]),
        }
    };
    let cab = String::from_utf8_lossy(&buf[..fim_cab]).into_owned();
    let mut linhas = cab.lines();
    let primeira = linhas.next().unwrap_or("");
    let mut partes = primeira.split_whitespace();
    let (metodo, alvo) = (partes.next().unwrap_or(""), partes.next().unwrap_or(""));
    let mut origem: Option<String> = None;
    let mut tamanho = 0usize;
    for l in linhas {
        if let Some((k, v)) = l.split_once(':') {
            match k.trim().to_ascii_lowercase().as_str() {
                "origin" => origem = Some(v.trim().to_string()),
                "content-length" => tamanho = v.trim().parse().unwrap_or(0),
                _ => {}
            }
        }
    }
    if !origem_permitida(origem.as_deref()) {
        let _ = responder(
            &s,
            403,
            None,
            r#"{"ok":false,"erro":"origem não permitida"}"#,
        );
        return;
    }
    let o = origem.as_deref();
    if metodo == "OPTIONS" {
        let _ = responder(&s, 204, o, "");
        return;
    }
    if tamanho > MAX_CORPO {
        let _ = responder(&s, 413, o, r#"{"ok":false,"erro":"arquivo grande demais"}"#);
        return;
    }
    let mut corpo = buf[fim_cab + 4..].to_vec();
    while corpo.len() < tamanho {
        match s.read(&mut tmp) {
            Ok(0) | Err(_) => break,
            Ok(n) => corpo.extend_from_slice(&tmp[..n]),
        }
    }
    corpo.truncate(tamanho);
    let r = tratar(estado, metodo, alvo, &corpo);
    let _ = responder(&s, r.status, o, &r.json);
    if let Some(rec) = r.recebido {
        ao_receber(rec);
    }
}

/// Atende conexões até o `listener` fechar.
pub fn servir(
    listener: TcpListener,
    estado: Estado,
    ao_receber: Arc<dyn Fn(Recebido) + Send + Sync>,
) {
    for conn in listener.incoming().flatten() {
        let (e, cb) = (estado.clone(), ao_receber.clone());
        std::thread::spawn(move || atender(conn, &e, &*cb));
    }
}

/// Liga a ponte na primeira porta livre; sem porta livre, segue sem ela (o BrUMaRe baixa o PNG).
pub fn iniciar(app: &AppHandle, estado: Estado) {
    let Some(listener) = PORTAS
        .iter()
        .find_map(|p| TcpListener::bind(("127.0.0.1", *p)).ok())
    else {
        return;
    };
    let app = app.clone();
    std::thread::spawn(move || {
        servir(
            listener,
            estado,
            Arc::new(move |r| {
                let _ = app.emit("brumare-recebido", r);
            }),
        )
    });
}

/// O app publica os projetos abertos e as figuras citadas; só raízes já liberadas entram.
#[tauri::command]
pub fn ponte_publicar(
    projetos: Vec<ProjetoPublicado>,
    roots: State<'_, Roots>,
    estado: State<'_, Estado>,
) -> Result<(), String> {
    let lista: Vec<Projeto> = projetos
        .into_iter()
        .filter_map(|p| {
            roots.check_root(&p.root).ok().map(|raiz| Projeto {
                nome: p.name,
                raiz,
                citados: p.cited,
            })
        })
        .collect();
    *estado.0.lock().expect("ponte lock") = lista;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn estado(dir: &std::path::Path) -> Estado {
        let e = Estado::default();
        e.0.lock().unwrap().push(Projeto {
            nome: "Tese".into(),
            raiz: dir.to_path_buf(),
            citados: vec!["fig-dos".into()],
        });
        e
    }

    #[test]
    fn origens() {
        assert!(origem_permitida(None));
        assert!(origem_permitida(Some("https://brunohdmacedo.tech")));
        assert!(origem_permitida(Some("http://127.0.0.1:8124")));
        assert!(origem_permitida(Some("http://localhost")));
        assert!(!origem_permitida(Some("https://evil.example")));
        assert!(!origem_permitida(Some("http://localhost.evil.com")));
        assert!(!origem_permitida(Some("http://127.0.0.1:80x")));
        assert!(!origem_permitida(Some("null")));
    }

    #[test]
    fn nomes() {
        assert!(nome_valido("fig-dos.png"));
        assert!(nome_valido("Bandas_1.PDF"));
        assert!(!nome_valido("../x.png"));
        assert!(!nome_valido("a/b.png"));
        assert!(!nome_valido("a\\b.png"));
        assert!(!nome_valido("x.exe"));
        assert!(!nome_valido("semext"));
        assert!(!nome_valido(".png"));
        assert!(!nome_valido("a..png"));
    }

    #[test]
    fn lista_e_grava() {
        let d = tempfile::tempdir().unwrap();
        let e = estado(d.path());
        let r = tratar(&e, "GET", "/brumare/projetos", b"");
        assert_eq!(r.status, 200);
        assert!(r.json.contains("fig-dos") && !r.json.contains(d.path().to_str().unwrap()));
        let r = tratar(
            &e,
            "POST",
            "/brumare/enviar?projeto=Tese&nome=fig-dos.png",
            &[137, 80, 78, 71],
        );
        assert_eq!(r.status, 200);
        assert_eq!(r.recebido.as_ref().unwrap().nome, "fig-dos.png");
        let f = d.path().join("brumare/figure/fig-dos.png");
        assert_eq!(std::fs::read(f).unwrap(), vec![137, 80, 78, 71]);
        assert_eq!(
            tratar(
                &e,
                "POST",
                "/brumare/enviar?projeto=Tese&nome=a.tex",
                b"\\begin{figure}\\end{figure}"
            )
            .status,
            200
        );
        // o .tex vai para brumare/tex e a imagem fica em brumare/figure
        assert!(d.path().join("brumare/tex/a.tex").exists());
        assert!(!d.path().join("brumare/figure/a.tex").exists());
    }

    #[test]
    fn recusa_o_que_nao_deve() {
        let d = tempfile::tempdir().unwrap();
        let e = estado(d.path());
        let q = |alvo: &str, c: &[u8]| tratar(&e, "POST", alvo, c).status;
        assert_eq!(q("/brumare/enviar?projeto=Tese&nome=..%2Fx.png", b"1"), 400);
        assert_eq!(q("/brumare/enviar?projeto=Tese&nome=a.exe", b"1"), 400);
        assert_eq!(q("/brumare/enviar?projeto=Outro&nome=a.png", b"1"), 404);
        assert_eq!(
            q("/brumare/enviar?projeto=Tese&nome=a.tex", b"\\input{x}"),
            400
        );
        assert_eq!(q("/brumare/enviar?projeto=Tese&nome=a.png", b""), 400);
        assert_eq!(q("/brumare/enviar?projeto=Tese", b"1"), 400);
        assert_eq!(tratar(&e, "GET", "/outra", b"").status, 404);
        assert!(!d.path().join("figuras").exists());
    }

    #[test]
    fn servidor_de_ponta_a_ponta() {
        let d = tempfile::tempdir().unwrap();
        let e = estado(d.path());
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let porta = l.local_addr().unwrap().port();
        let visto = Arc::new(Mutex::new(Vec::<String>::new()));
        let v2 = visto.clone();
        std::thread::spawn(move || {
            servir(l, e, Arc::new(move |r| v2.lock().unwrap().push(r.nome)))
        });
        let pedir = |req: String| -> String {
            let mut s = TcpStream::connect(("127.0.0.1", porta)).unwrap();
            s.write_all(req.as_bytes()).unwrap();
            let mut out = String::new();
            s.read_to_string(&mut out).unwrap();
            out
        };
        let pre = pedir("OPTIONS /brumare/enviar HTTP/1.1\r\nHost: x\r\nOrigin: https://brunohdmacedo.tech\r\n\r\n".into());
        assert!(pre.starts_with("HTTP/1.1 204") && pre.contains("Allow-Private-Network: true"));
        let ruim = pedir(
            "GET /brumare/projetos HTTP/1.1\r\nHost: x\r\nOrigin: https://evil.example\r\n\r\n"
                .into(),
        );
        assert!(ruim.starts_with("HTTP/1.1 403") && !ruim.contains("Allow-Origin"));
        let ok = pedir("POST /brumare/enviar?projeto=Tese&nome=a.png HTTP/1.1\r\nHost: x\r\nOrigin: https://brunohdmacedo.tech\r\nContent-Length: 3\r\n\r\nabc".into());
        assert!(ok.starts_with("HTTP/1.1 200") && ok.contains("brumare/figure/a.png"));
        std::thread::sleep(Duration::from_millis(200));
        assert_eq!(visto.lock().unwrap().as_slice(), ["a.png"]);
        assert_eq!(
            std::fs::read(d.path().join("brumare/figure/a.png")).unwrap(),
            b"abc"
        );
    }
}
