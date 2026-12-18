//! Documento de exemplo criado em novos projetos. Usa pacotes externos comuns
//! para validar a instalação automática de pacotes em qualquer motor.

const MAIN_TEX: &str = r#"\documentclass[11pt,a4paper]{article}
\usepackage{iftex}
\ifPDFTeX
  \usepackage[T1]{fontenc}
  \usepackage{lmodern}
\else
  \usepackage{fontspec}
\fi
\usepackage[brazilian]{babel}
\usepackage{amsmath,amssymb}
\usepackage{graphicx}
\usepackage{booktabs}
\usepackage{siunitx}
\usepackage{tikz}
\usetikzlibrary{arrows.meta,positioning}
\usepackage[numbers]{natbib}
\usepackage[colorlinks=true,linkcolor=blue,citecolor=teal]{hyperref}

\title{Bem-vindo ao CapivaTeX}
\author{Seu Nome}
\date{\today}

\begin{document}
\maketitle

\begin{abstract}
Este é um documento de exemplo. Edite à esquerda e veja o PDF à direita.
Use \texttt{Ctrl+Enter} para compilar e \texttt{Ctrl+S} para salvar.
\end{abstract}

\section{Introdução}\label{sec:intro}
O \LaTeX{} foi criado por Lamport~\cite{lamport1994} sobre o \TeX{} de Knuth~\cite{knuth1984}.
Veja a Equação~\eqref{eq:gauss} e a Figura~\ref{fig:fluxo}.

\begin{equation}\label{eq:gauss}
  \int_{-\infty}^{\infty} e^{-x^2}\,\mathrm{d}x = \sqrt{\pi}
\end{equation}

\section{Tabela}
\begin{table}[h]
  \centering
  \caption{Medidas de exemplo.}
  \begin{tabular}{lS[table-format=2.2]}
    \toprule
    Grandeza & {Valor} \\
    \midrule
    Comprimento & 12.50 \\
    Massa       & 3.14 \\
    \bottomrule
  \end{tabular}
\end{table}

A velocidade da luz é \SI{299792458}{\metre\per\second}.

\section{Figura com TikZ}
\begin{figure}[h]
  \centering
  \begin{tikzpicture}[node distance=2.2cm, box/.style={draw, rounded corners, fill=teal!15, minimum width=2cm, minimum height=8mm}]
    \node[box] (src) {Fonte .tex};
    \node[box, right=of src] (eng) {Motor};
    \node[box, right=of eng] (pdf) {PDF};
    \draw[-Stealth, thick] (src) -- (eng);
    \draw[-Stealth, thick] (eng) -- (pdf);
  \end{tikzpicture}
  \caption{Fluxo de compilação.}\label{fig:fluxo}
\end{figure}

\bibliographystyle{plainnat}
\bibliography{refs}
\end{document}
"#;

const REFS_BIB: &str = r#"@book{knuth1984,
  author    = {Donald E. Knuth},
  title     = {The {\TeX}book},
  publisher = {Addison-Wesley},
  year      = {1984}
}

@book{lamport1994,
  author    = {Leslie Lamport},
  title     = {{\LaTeX}: A Document Preparation System},
  publisher = {Addison-Wesley},
  edition   = {2},
  year      = {1994}
}
"#;

pub fn sample_files() -> [(&'static str, &'static str); 2] {
    [("main.tex", MAIN_TEX), ("refs.bib", REFS_BIB)]
}
