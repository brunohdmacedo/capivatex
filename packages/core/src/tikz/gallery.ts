// Galeria de figuras prontas: código TikZ completo, pronto para arrastar ao editor ou inserir no cursor.
// Cada figura declara o preâmbulo de que precisa; ao inserir, o que faltar entra antes de \begin{document}.
// `scripts/check-gallery.mjs` compila todas elas com o Tectonic.

export type GalleryCategory = 'physics' | 'math' | 'chemistry' | 'general' | 'threeD';

export interface GalleryFigure {
  id: string;
  category: GalleryCategory;
  /** Desenhada em três dimensões. */
  threeD: boolean;
  pt: string;
  en: string;
  /** Palavras de busca (sem acento), além do nome. */
  keywords: string;
  /** Linhas de preâmbulo (no formato que `missingPreamble` reconhece). */
  preamble: string[];
  code: string;
}

export const GALLERY_CATEGORIES: readonly { id: GalleryCategory; pt: string; en: string }[] = [
  { id: 'physics', pt: 'Física', en: 'Physics' },
  { id: 'math', pt: 'Matemática', en: 'Mathematics' },
  { id: 'chemistry', pt: 'Química', en: 'Chemistry' },
  { id: 'general', pt: 'Geral', en: 'General' },
  { id: 'threeD', pt: '3D', en: '3D' },
];

const TIKZ = '\\usepackage{tikz}';
const PGF = ['\\usepackage{pgfplots}', '\\pgfplotsset{compat=1.18}'];
const lib = (...l: string[]): string => `\\usetikzlibrary{${l.join(',')}}`;
const tp = (body: string, opts = ''): string =>
  `\\begin{tikzpicture}${opts}\n${body.trim()}\n\\end{tikzpicture}`;

/** Projeção isométrica: x para baixo à esquerda, y para baixo à direita, z para cima. */
const ISO = '[x={(-0.866cm,-0.5cm)},y={(0.866cm,-0.5cm)},z={(0cm,1cm)},line join=round]';

const f = (
  id: string,
  category: GalleryCategory,
  pt: string,
  en: string,
  keywords: string,
  preamble: string[],
  code: string,
  threeD = false,
): GalleryFigure => ({ id, category, threeD, pt, en, keywords, preamble, code });

export const GALLERY: readonly GalleryFigure[] = [
  // ======================================================== FÍSICA
  f(
    'projectile',
    'physics',
    'Lançamento oblíquo',
    'Projectile motion',
    'trajetoria parabola velocidade angulo cinematica',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[->,>=Stealth] (0,0) -- (7,0) node[right] {$x$};
\draw[->,>=Stealth] (0,0) -- (0,3.2) node[above] {$y$};
\draw[thick,blue,domain=0:6,samples=60,smooth] plot (\x,{1.4*\x-0.233*\x*\x});
\draw[->,>=Stealth,red,thick] (0,0) -- (1.5,1.5) node[above left] {$\vec v_0$};
\draw (0.9,0) arc (0:45:0.9) node[midway,right] {$\theta$};
\draw[dashed] (3,0) -- (3,2.1);
\node[below] at (3,0) {$x_{\max}/2$};
\node[below] at (6,0) {$R$};
\node[above] at (3,2.1) {$h_{\max}$};
`,
    ),
  ),
  f(
    'incline-forces',
    'physics',
    'Forças em plano inclinado',
    'Forces on an incline',
    'diagrama corpo livre normal peso atrito dinamica',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[thick] (0,0) -- (6,0) -- (6,3.464) -- cycle;
\draw (1.2,0) arc (0:30:1.2);
\node at (1.55,0.25) {\small $\theta$};
\begin{scope}[shift={(3,1.732)},rotate=30]
  \draw[thick,fill=gray!20] (-0.5,0) rectangle (0.5,0.8);
  \draw[->,>=Stealth,thick,red] (0,0.4) -- (0,2.0) node[above left] {$\vec N$};
  \draw[->,>=Stealth,thick,blue] (0,0.4) -- (1.6,0.4) node[above] {$\vec f$};
\end{scope}
\draw[->,>=Stealth,thick,green!50!black] (2.567,2.432) -- ++(0,-1.5) node[below] {$\vec P$};
`,
    ),
  ),
  f(
    'pendulum',
    'physics',
    'Pêndulo simples',
    'Simple pendulum',
    'oscilacao angulo fio massa harmonico',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[thick] (-1.2,0) -- (1.2,0);
\foreach \x in {-1.2,-0.9,...,1.2} \draw (\x,0) -- (\x-0.2,0.2);
\draw[dashed] (0,0) -- (0,-3.4);
\draw[thick] (0,0) -- (-1.4,-2.8) node[midway,left] {$L$};
\fill[blue!60] (-1.4,-2.8) circle (0.22);
\draw (0,-1) arc (-90:-116.5:1) node[midway,below] {$\theta$};
\draw[->,>=Stealth,thick,red] (-1.4,-2.8) -- ++(0,-1) node[below] {$m\vec g$};
`,
    ),
  ),
  f(
    'mass-spring',
    'physics',
    'Sistema massa-mola',
    'Mass-spring system',
    'oscilador harmonico hooke mola bloco',
    [TIKZ, lib('arrows.meta', 'decorations.pathmorphing')],
    tp(
      String.raw`
\draw[thick] (0,-0.5) -- (0,1);
\foreach \y in {-0.5,-0.2,...,0.9} \draw (0,\y) -- (-0.2,\y-0.2);
\draw[thick] (-0.4,-0.5) -- (6,-0.5);
\draw[thick,decorate,decoration={coil,aspect=0.5,segment length=5pt,amplitude=5pt}] (0,0.25) -- (3,0.25);
\draw[thick,fill=blue!15] (3,-0.5) rectangle (4.2,1);
\node at (3.6,0.25) {$m$};
\draw[->,>=Stealth,red,thick] (4.2,0.25) -- (5.4,0.25) node[above] {$\vec F$};
\draw[<->,>=Stealth] (3,-0.9) -- (3.6,-0.9) node[midway,below] {$x$};
\node[above] at (1.5,0.6) {$k$};
`,
    ),
  ),
  f(
    'atwood',
    'physics',
    'Máquina de Atwood',
    'Atwood machine',
    'polia massas corda aceleracao',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[thick] (-1,3.4) -- (1,3.4);
\foreach \x in {-1,-0.7,...,1} \draw (\x,3.4) -- (\x+0.2,3.6);
\draw[thick] (0,3.4) -- (0,3);
\draw[thick,fill=gray!20] (0,2.5) circle (0.5);
\fill (0,2.5) circle (0.05);
\draw[thick] (-0.5,2.5) -- (-0.5,0.9);
\draw[thick] (0.5,2.5) -- (0.5,1.7);
\draw[thick,fill=blue!20] (-0.9,0.3) rectangle (-0.1,0.9);
\node at (-0.5,0.6) {$m_1$};
\draw[thick,fill=red!20] (0.1,0.9) rectangle (0.9,1.7);
\node at (0.5,1.3) {$m_2$};
\draw[->,>=Stealth,thick] (-1.3,0.6) -- (-1.3,-0.2) node[below] {$\vec a$};
\draw[->,>=Stealth,thick] (1.3,1.3) -- (1.3,2.1) node[above] {$\vec a$};
`,
    ),
  ),
  f(
    'circular-motion',
    'physics',
    'Movimento circular',
    'Circular motion',
    'velocidade centripeta aceleracao raio omega',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[thin,gray] (0,0) circle (2);
\fill (0,0) circle (0.05) node[below left] {$O$};
\coordinate (P) at (60:2);
\fill[blue] (P) circle (0.09) node[above right] {$P$};
\draw[dashed] (0,0) -- (P) node[midway,above left] {$r$};
\draw[->,>=Stealth,thick,red] (P) -- ++(150:1.3) node[above left] {$\vec v$};
\draw[->,>=Stealth,thick,green!50!black] (P) -- ++(240:1.1) node[below] {$\vec a_c$};
\draw[->,>=Stealth] (0.8,0) arc (0:60:0.8) node[midway,right] {$\theta$};
`,
    ),
  ),
  f(
    'vector-sum',
    'physics',
    'Soma de vetores',
    'Vector addition',
    'resultante paralelogramo componentes',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[->,>=Stealth,thick,blue] (0,0) -- (3,1) node[midway,below right] {$\vec A$};
\draw[->,>=Stealth,thick,red] (0,0) -- (1,2.2) node[midway,left] {$\vec B$};
\draw[dashed,blue] (1,2.2) -- (4,3.2);
\draw[dashed,red] (3,1) -- (4,3.2);
\draw[->,>=Stealth,very thick,green!50!black] (0,0) -- (4,3.2) node[midway,above] {$\vec R=\vec A+\vec B$};
`,
    ),
  ),
  f(
    'lens',
    'physics',
    'Lente convergente (raios)',
    'Converging lens (rays)',
    'optica imagem foco raios objeto',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[->,>=Stealth] (-5,0) -- (5.5,0) node[right] {eixo};
\draw[thick,<->,>=Stealth] (0,-2) -- (0,2);
\fill (-2,0) circle (0.05) node[below] {$F$};
\fill (2,0) circle (0.05) node[below] {$F'$};
\draw[->,>=Stealth,very thick,blue] (-4,0) -- (-4,1.2) node[above] {$O$};
\draw[red,thick] (-4,1.2) -- (0,1.2) -- (4.2,-1.26);
\draw[green!50!black,thick] (-4,1.2) -- (0,0) -- (4,-1.2);
\draw[->,>=Stealth,very thick,blue] (4,0) -- (4,-1.2) node[below] {$I$};
`,
    ),
  ),
  f(
    'refraction',
    'physics',
    'Refração (lei de Snell)',
    'Refraction (Snell’s law)',
    'luz indice normal angulo incidencia',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\fill[blue!10] (-3,-2.5) rectangle (3,0);
\draw (-3,0) -- (3,0);
\draw[dashed] (0,-2.5) -- (0,2.5) node[above] {normal};
\draw[->,>=Stealth,very thick,red] (-1.8,2.1) -- (0,0);
\draw[->,>=Stealth,very thick,red] (0,0) -- (1.2,-2.1);
\draw (0,1) arc (90:130:1) node[midway,above] {$\theta_1$};
\draw (0,-1) arc (-90:-60:1) node[midway,below] {$\theta_2$};
\node at (2.2,1) {$n_1$};
\node at (2.2,-1) {$n_2$};
`,
    ),
  ),
  f(
    'rc-circuit',
    'physics',
    'Circuito RC',
    'RC circuit',
    'resistor capacitor fonte circuito eletrico carga',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw (0,0) -- (0,1) (0,2) -- (0,3) -- (2,3);
\draw[thick] (-0.4,1) -- (0.4,1);
\draw[thick] (-0.2,2) -- (0.2,2);
\node[left] at (-0.5,1.5) {$\varepsilon$};
\draw (2,3) -- (2.5,3);
\draw[thick] (2.5,2.8) rectangle (3.9,3.2);
\node[above] at (3.2,3.25) {$R$};
\draw (3.9,3) -- (5,3) -- (5,2.1);
\draw[thick] (4.6,2.1) -- (5.4,2.1);
\draw[thick] (4.6,1.8) -- (5.4,1.8);
\node[right] at (5.5,2) {$C$};
\draw (5,1.8) -- (5,0) -- (0,0);
\draw[->,>=Stealth] (1.2,3.35) -- (1.9,3.35) node[midway,above] {$i$};
`,
    ),
  ),
  f(
    'dipole-field',
    'physics',
    'Campo elétrico de um dipolo',
    'Electric dipole field',
    'carga positiva negativa linhas de campo eletrostatica',
    [TIKZ, lib('decorations.markings', 'arrows.meta')],
    tp(
      String.raw`
\foreach \a in {-60,-30,0,30,60}
  \draw[blue!70,postaction={decorate,decoration={markings,mark=at position 0.55 with {\arrow{Stealth}}}}]
    (-1.5,0) .. controls ++(\a:2.2) and ++(180-\a:2.2) .. (1.5,0);
\foreach \a in {120,150,180}
  \draw[blue!70,postaction={decorate,decoration={markings,mark=at position 0.55 with {\arrow{Stealth}}}}]
    (-1.5,0) .. controls ++(\a:1.2) and ++(-0.8,1.2) .. (-3.4,2.2);
\fill[red] (-1.5,0) circle (0.2) node[white] {\small $+$};
\fill[blue] (1.5,0) circle (0.2) node[white] {\small $-$};
`,
    ),
  ),
  f(
    'lorentz',
    'physics',
    'Partícula num campo magnético',
    'Charged particle in a magnetic field',
    'forca de lorentz ciclotron orbita B',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\foreach \x in {-2.6,-1.3,...,2.6}
  \foreach \y in {-2.6,-1.3,...,2.6} {
    \draw[gray] (\x,\y) circle (0.12);
    \draw[gray] (\x-0.085,\y-0.085) -- (\x+0.085,\y+0.085) (\x-0.085,\y+0.085) -- (\x+0.085,\y-0.085);
  }
\draw[very thick,blue] (0,0) circle (1.6);
\fill[red] (1.6,0) circle (0.12) node[right] {$q$};
\draw[->,>=Stealth,thick,red] (1.6,0) -- (1.6,1.2) node[right] {$\vec v$};
\draw[->,>=Stealth,thick,green!50!black] (1.6,0) -- (0.4,0) node[below] {$\vec F$};
\node at (-2.9,2.9) {$\vec B\ \otimes$};
`,
    ),
  ),
  f(
    'energy-levels',
    'physics',
    'Níveis de energia e transições',
    'Energy levels and transitions',
    'atomo hidrogenio bohr emissao absorcao espectro',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[->,>=Stealth] (-0.4,0) -- (-0.4,5.2) node[above] {$E$};
\foreach \n/\y in {1/0,2/2.4,3/3.4,4/3.9,5/4.2} {
  \draw[thick] (0,\y) -- (3,\y) node[right] {$n=\n$};
}
\draw[->,>=Stealth,red,thick] (0.6,2.4) -- (0.6,0.05) node[midway,left] {Lyman};
\draw[->,>=Stealth,blue,thick] (1.4,3.4) -- (1.4,2.45) node[midway,left] {Balmer};
\draw[->,>=Stealth,green!50!black,thick] (2.2,4.2) -- (2.2,3.45) node[midway,left] {Paschen};
`,
    ),
  ),
  f(
    'bohr-atom',
    'physics',
    'Modelo atômico de Bohr',
    'Bohr atom model',
    'nucleo eletron orbita camadas',
    [TIKZ],
    tp(
      String.raw`
\fill[red!70] (0,0) circle (0.3);
\node[white] at (0,0) {\small $+$};
\foreach \r in {0.9,1.5,2.1} \draw[gray] (0,0) circle (\r);
\fill[blue] (0.9,0) circle (0.1);
\fill[blue] (-0.64,0.64) circle (0.1);
\fill[blue] (1.5,0) circle (0.1);
\fill[blue] (-1.06,-1.06) circle (0.1);
\fill[blue] (0,2.1) circle (0.1);
`,
    ),
  ),
  f(
    'wave',
    'physics',
    'Onda senoidal',
    'Sine wave',
    'comprimento de onda amplitude periodo ondulatoria',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[->,>=Stealth] (0,0) -- (7.4,0) node[right] {$x$};
\draw[->,>=Stealth] (0,-1.5) -- (0,1.7) node[above] {$y$};
\draw[very thick,blue,domain=0:7,samples=100,smooth] plot (\x,{1.1*sin(\x*180/1.75)});
\draw[<->,>=Stealth] (0.0,-1.35) -- (3.5,-1.35) node[midway,below] {$\lambda$};
\draw[<->,>=Stealth,red] (0.875,0) -- (0.875,1.1) node[midway,right] {$A$};
`,
    ),
  ),
  f(
    'standing-wave',
    'physics',
    'Ondas estacionárias',
    'Standing waves',
    'harmonicos corda nos ventres fixas',
    [TIKZ],
    tp(
      String.raw`
\foreach \n/\y in {1/0,2/-2.2,3/-4.4} {
  \draw[thick] (0,\y) -- (6,\y);
  \fill (0,\y) circle (0.07) (6,\y) circle (0.07);
  \draw[blue,thick,domain=0:6,samples=80,smooth] plot (\x,{\y+0.8*sin(\n*\x*180/6)});
  \draw[blue,thick,dashed,domain=0:6,samples=80,smooth] plot (\x,{\y-0.8*sin(\n*\x*180/6)});
  \node[right] at (6.2,\y) {$n=\n$};
}
`,
    ),
  ),
  f(
    'double-slit',
    'physics',
    'Dupla fenda',
    'Double slit',
    'interferencia difracao young luz franjas',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[thick] (0,-2.5) -- (0,-0.45) (0,-0.15) -- (0,0.15) (0,0.45) -- (0,2.5);
\draw[->,>=Stealth,thick] (-2.5,0) -- (-0.3,0) node[midway,above] {\small onda plana};
\foreach \a in {-25,-12,0,12,25} \draw[blue!60] (0,0.3) -- (5,{0.3+5*tan(\a)});
\foreach \a in {-25,-12,0,12,25} \draw[blue!60] (0,-0.3) -- (5,{-0.3+5*tan(\a)});
\draw[very thick] (5,-2.6) -- (5,2.6);
\draw[red,very thick,domain=-2.4:2.4,samples=120,smooth] plot ({5+0.9*(cos(\x*270))^2},\x);
`,
    ),
  ),
  f(
    'potential-well',
    'physics',
    'Poço de potencial infinito',
    'Infinite square well',
    'mecanica quantica funcao de onda estados',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[very thick] (0,3.6) -- (0,0) -- (4,0) -- (4,3.6);
\foreach \n/\e in {1/0.4,2/1.2,3/2.4} {
  \draw[gray,dashed] (0,\e) -- (4,\e);
  \draw[blue,thick,domain=0:4,samples=80,smooth] plot (\x,{\e+0.35*sin(\n*\x*180/4)});
  \node[right] at (4.1,\e) {$n=\n$};
}
\node[below] at (0,0) {$0$};
\node[below] at (4,0) {$L$};
\node[left] at (0,3.4) {$V=\infty$};
`,
    ),
  ),
  f(
    'band-structure',
    'physics',
    'Bandas de energia (esquema)',
    'Energy bands (sketch)',
    'semicondutor gap valencia conducao fermi materiais',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[->,>=Stealth] (0,0) -- (0,5) node[above] {$E$};
\draw[->,>=Stealth] (0,2.5) -- (6,2.5) node[right] {$\mathbf k$};
\draw[very thick,blue,domain=-2.8:2.8,samples=60,smooth] plot ({3+\x},{3.7+0.12*\x*\x});
\draw[very thick,red,domain=-2.8:2.8,samples=60,smooth] plot ({3+\x},{1.4-0.12*\x*\x});
\draw[dashed] (0,2.55) -- (6,2.55);
\node[right] at (0.2,4.4) {\small banda de condução};
\node[right] at (0.2,0.6) {\small banda de valência};
\draw[<->,>=Stealth,green!50!black] (3,1.4) -- (3,3.7) node[midway,right] {$E_g$};
\node[above] at (3,0) {$\Gamma$};
`,
    ),
  ),
  f(
    'feynman-ee',
    'physics',
    'Diagrama de Feynman (e⁺e⁻ → μ⁺μ⁻)',
    'Feynman diagram (e+e- to mu+mu-)',
    'particulas fotons vertice aniquilacao',
    [TIKZ, lib('arrows.meta', 'decorations.pathmorphing')],
    tp(
      String.raw`
\draw[thick,->,>=Stealth] (-2,-1.4) -- (-0.8,0) node[pos=0.2,below left] {$e^-$};
\draw[thick,<-,>=Stealth] (-2,1.4) -- (-0.8,0) node[pos=0.2,above left] {$e^+$};
\draw[thick,decorate,decoration={snake,amplitude=1.5pt,segment length=6pt}] (-0.8,0) -- (1.4,0) node[midway,above] {$\gamma$};
\draw[thick,->,>=Stealth] (1.4,0) -- (2.6,1.4) node[pos=0.8,above right] {$\mu^-$};
\draw[thick,<-,>=Stealth] (1.4,0) -- (2.6,-1.4) node[pos=0.8,below right] {$\mu^+$};
\fill (-0.8,0) circle (0.06) (1.4,0) circle (0.06);
`,
    ),
  ),
  f(
    'carnot',
    'physics',
    'Ciclo de Carnot (diagrama P–V)',
    'Carnot cycle (P–V)',
    'termodinamica isoterma adiabatica pressao volume',
    [TIKZ, lib('arrows.meta', 'decorations.markings')],
    tp(
      String.raw`
\draw[->,>=Stealth] (0,0) -- (6,0) node[right] {$V$};
\draw[->,>=Stealth] (0,0) -- (0,5) node[above] {$P$};
\draw[very thick,red,domain=1:2.6,samples=40,smooth] plot (\x,{3.6/\x+0.7});
\draw[very thick,orange,domain=2.6:4.2,samples=40,smooth] plot (\x,{2.2*(2.6/\x)^1.4+0.3});
\draw[very thick,blue,domain=4.2:2.2,samples=40,smooth] plot (\x,{1.5/\x*2.2+0.2});
\draw[very thick,cyan,domain=2.2:1,samples=40,smooth] plot (\x,{1.8*(2.2/\x)^1.2-0.7});
\node at (1,4.4) {$A$};
\node at (2.8,2.5) {$B$};
\node at (4.4,1.2) {$C$};
\node at (2.4,1.4) {$D$};
`,
    ),
  ),

  // ======================================================== MATEMÁTICA
  f(
    'unit-circle',
    'math',
    'Círculo unitário',
    'Unit circle',
    'seno cosseno tangente trigonometria angulo',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[->,>=Stealth] (-1.7,0) -- (1.9,0) node[right] {$x$};
\draw[->,>=Stealth] (0,-1.7) -- (0,1.9) node[above] {$y$};
\draw[thick] (0,0) circle (1.5);
\coordinate (P) at (40:1.5);
\draw[thick,blue] (0,0) -- (P);
\draw[red,thick] (P) -- (P |- 0,0) node[midway,right] {$\sin\theta$};
\draw[green!50!black,thick] (0,0) -- (P |- 0,0) node[midway,below] {$\cos\theta$};
\draw (0.5,0) arc (0:40:0.5) node[midway,right] {$\theta$};
\fill (P) circle (0.05);
`,
    ),
  ),
  f(
    'riemann',
    'math',
    'Soma de Riemann',
    'Riemann sum',
    'integral area retangulos calculo',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[->,>=Stealth] (0,0) -- (5.6,0) node[right] {$x$};
\draw[->,>=Stealth] (0,0) -- (0,3.4) node[above] {$y$};
\foreach \i in {0,...,7} {
  \pgfmathsetmacro{\xa}{0.6*\i}
  \pgfmathsetmacro{\h}{0.4+0.25*(\xa+0.3)+0.08*(\xa+0.3)*(\xa+0.3)}
  \draw[fill=blue!20] (\xa,0) rectangle (\xa+0.6,\h);
}
\draw[very thick,red,domain=0:4.8,samples=60,smooth] plot (\x,{0.4+0.25*\x+0.08*\x*\x});
\node[below] at (0,0) {$a$};
\node[below] at (4.8,0) {$b$};
`,
    ),
  ),
  f(
    'area-between',
    'math',
    'Área entre duas curvas',
    'Area between curves',
    'integral definida calculo regiao',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[->,>=Stealth] (-0.4,0) -- (4.8,0) node[right] {$x$};
\draw[->,>=Stealth] (0,-0.4) -- (0,3.6) node[above] {$y$};
\fill[blue!20] plot[domain=0.5:3.5,samples=60,smooth] (\x,{0.5*\x+0.5}) -- plot[domain=3.5:0.5,samples=60,smooth] (\x,{0.25*\x*\x-0.1*\x+0.3}) -- cycle;
\draw[very thick,red,domain=0:4,samples=60,smooth] plot (\x,{0.5*\x+0.5}) node[right] {$f$};
\draw[very thick,blue,domain=0:4,samples=60,smooth] plot (\x,{0.25*\x*\x-0.1*\x+0.3}) node[right] {$g$};
\draw[dashed] (0.5,0) -- (0.5,0.75) (3.5,0) -- (3.5,2.25);
\node[below] at (0.5,0) {$a$};
\node[below] at (3.5,0) {$b$};
`,
    ),
  ),
  f(
    'tangent-line',
    'math',
    'Reta tangente e secante',
    'Tangent and secant lines',
    'derivada limite inclinacao calculo',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[->,>=Stealth] (-0.3,0) -- (5.2,0) node[right] {$x$};
\draw[->,>=Stealth] (0,-0.3) -- (0,3.8) node[above] {$y$};
\draw[very thick,blue,domain=0.2:4.6,samples=60,smooth] plot (\x,{0.15*\x*\x+0.5});
\draw[red,thick] (1.2,0.716) -- (3.6,3.2) node[right] {secante};
\draw[green!50!black,thick,domain=0.3:3.2] plot (\x,{0.6*\x+0.0}) node[right] {tangente};
\fill (1.2,0.716) circle (0.06) node[above left] {$P$};
\fill (3.6,2.444) circle (0.06) node[above] {$Q$};
`,
    ),
  ),
  f(
    'right-triangle',
    'math',
    'Triângulo retângulo',
    'Right triangle',
    'pitagoras catetos hipotenusa geometria',
    [TIKZ, lib('angles', 'quotes')],
    tp(
      String.raw`
\coordinate (A) at (0,0);
\coordinate (B) at (4,0);
\coordinate (C) at (4,3);
\draw[thick,fill=blue!10] (A) -- (B) -- (C) -- cycle;
\draw (3.7,0) -- (3.7,0.3) -- (4,0.3);
\node[below] at (2,0) {$b$};
\node[right] at (4,1.5) {$a$};
\node[above left] at (2,1.5) {$c$};
\pic[draw,angle radius=0.7cm,"$\alpha$" shift={(0.2cm,0.05cm)}] {angle=B--A--C};
\node[below left] at (A) {$A$};
\node[below right] at (B) {$B$};
\node[above right] at (C) {$C$};
`,
    ),
  ),
  f(
    'circle-geometry',
    'math',
    'Elementos da circunferência',
    'Circle elements',
    'raio corda tangente diametro arco secante',
    [TIKZ],
    tp(
      String.raw`
\draw[thick] (0,0) circle (2);
\fill (0,0) circle (0.05) node[below left] {$O$};
\draw[blue,thick] (0,0) -- (40:2) node[midway,above] {$r$};
\draw[red,thick] (-2,0) -- (2,0) node[midway,below] {$d$};
\draw[green!50!black,thick] (130:2) -- (230:2) node[midway,left] {corda};
\draw[orange,thick] (2,-1.5) -- (2,1.5) node[right] {tangente};
\draw[very thick,purple] (-30:2) arc (-30:-80:2);
\node[purple] at (-55:2.5) {arco};
`,
    ),
  ),
  f(
    'venn',
    'math',
    'Diagrama de Venn (3 conjuntos)',
    'Venn diagram (3 sets)',
    'conjuntos uniao intersecao logica',
    [TIKZ],
    tp(
      String.raw`
\begin{scope}[blend group=soft light]
  \fill[red!40] (0,0) circle (1.4);
  \fill[blue!40] (1.6,0) circle (1.4);
  \fill[green!40] (0.8,-1.4) circle (1.4);
\end{scope}
\draw (0,0) circle (1.4) (1.6,0) circle (1.4) (0.8,-1.4) circle (1.4);
\node at (-0.6,0.6) {$A$};
\node at (2.2,0.6) {$B$};
\node at (0.8,-2.4) {$C$};
\node at (0.8,0.1) {\small $A\cap B$};
`,
    ).replace('\\begin{tikzpicture}', '\\begin{tikzpicture}[scale=0.9]'),
  ),
  f(
    'binary-tree',
    'math',
    'Árvore binária',
    'Binary tree',
    'grafo no filho raiz estrutura de dados',
    [TIKZ],
    tp(
      String.raw`
\node[circle,draw] {8}
  child { node[circle,draw] {3}
    child { node[circle,draw] {1} }
    child { node[circle,draw] {6} }
  }
  child { node[circle,draw] {10}
    child[missing]
    child { node[circle,draw] {14} }
  };
`,
      '[level distance=1.2cm,sibling distance=2.2cm,every node/.style={minimum size=0.7cm}]',
    ),
  ),
  f(
    'graph',
    'math',
    'Grafo',
    'Graph',
    'vertices arestas rede teoria dos grafos',
    [TIKZ],
    tp(
      String.raw`
\foreach \i/\a in {1/90,2/18,3/-54,4/-126,5/162} {
  \node[circle,draw,fill=blue!15,minimum size=0.8cm] (v\i) at (\a:2) {\i};
}
\draw (v1) -- (v2) -- (v3) -- (v4) -- (v5) -- (v1);
\draw (v1) -- (v3) (v2) -- (v4) (v1) -- (v4);
`,
    ),
  ),
  f(
    'vector-field-2d',
    'math',
    'Campo vetorial 2D',
    '2D vector field',
    'rotacional divergencia setas',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\foreach \x in {-2,-1,...,2}
  \foreach \y in {-2,-1,...,2} {
    \pgfmathsetmacro{\len}{0.35/max(0.5,sqrt(\x*\x+\y*\y))}
    \draw[->,>=Stealth,blue!70!black] (\x,\y) -- ++({-\y*\len},{\x*\len});
  }
\draw[->,>=Stealth] (-2.6,0) -- (2.8,0) node[right] {$x$};
\draw[->,>=Stealth] (0,-2.6) -- (0,2.8) node[above] {$y$};
`,
    ),
  ),
  f(
    'polar-rose',
    'math',
    'Rosa polar',
    'Polar rose',
    'coordenadas polares curva r teta',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[->,>=Stealth] (-2.4,0) -- (2.6,0) node[right] {$x$};
\draw[->,>=Stealth] (0,-2.4) -- (0,2.6) node[above] {$y$};
\draw[very thick,red,domain=0:180,samples=200,smooth] plot ({2*cos(3*\x)*cos(\x)},{2*cos(3*\x)*sin(\x)});
\node at (2.4,2.2) {$r=2\cos 3\theta$};
`,
    ),
  ),
  f(
    'complex-plane',
    'math',
    'Plano complexo',
    'Complex plane',
    'modulo argumento numero complexo argand',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[->,>=Stealth] (-1,0) -- (4.5,0) node[right] {$\mathrm{Re}$};
\draw[->,>=Stealth] (0,-1) -- (0,3.5) node[above] {$\mathrm{Im}$};
\draw[->,>=Stealth,very thick,blue] (0,0) -- (3,2.2) node[above right] {$z=a+bi$};
\draw[dashed] (3,0) -- (3,2.2) node[midway,right] {$b$};
\draw[dashed] (0,2.2) -- (3,2.2);
\node[below] at (3,0) {$a$};
\draw (0.9,0) arc (0:36:0.9) node[midway,right] {$\varphi$};
\node[above left] at (1.4,1.2) {$|z|$};
`,
    ),
  ),
  f(
    'commutative-diagram',
    'math',
    'Diagrama comutativo',
    'Commutative diagram',
    'categorias setas funtores algebra',
    [TIKZ, lib('matrix', 'arrows.meta')],
    tp(
      String.raw`
\matrix (m) [matrix of math nodes,row sep=2.4em,column sep=3em] {
  A & B \\
  C & D \\
};
\draw[->,>=Stealth] (m-1-1) -- node[above] {$f$} (m-1-2);
\draw[->,>=Stealth] (m-1-1) -- node[left] {$g$} (m-2-1);
\draw[->,>=Stealth] (m-1-2) -- node[right] {$h$} (m-2-2);
\draw[->,>=Stealth] (m-2-1) -- node[below] {$k$} (m-2-2);
`,
    ),
  ),
  f(
    'function-plot',
    'math',
    'Gráfico de funções',
    'Function plot',
    'eixos parabola seno exponencial grade',
    PGF,
    String.raw`\begin{tikzpicture}
\begin{axis}[axis lines=middle,xlabel={$x$},ylabel={$y$},xmin=-3.5,xmax=3.5,ymin=-2,ymax=5,grid=both,legend pos=north west,width=9cm,height=6cm]
  \addplot[blue,very thick,domain=-3:3,samples=100] {x^2/2};
  \addplot[red,very thick,domain=-3.4:3.4,samples=100] {2*sin(deg(x))};
  \legend{$x^2/2$,$2\sin x$}
\end{axis}
\end{tikzpicture}`,
  ),
  f(
    'histogram',
    'math',
    'Histograma e curva normal',
    'Histogram and normal curve',
    'estatistica distribuicao gaussiana barras',
    PGF,
    String.raw`\begin{tikzpicture}
\begin{axis}[ybar interval,xlabel={$x$},ylabel={frequência},ymin=0,width=9cm,height=6cm]
  \addplot[fill=blue!25] coordinates {(-3,1) (-2,4) (-1,10) (0,16) (1,10) (2,4) (3,1) (4,0)};
  \addplot[red,very thick,domain=-3:4,samples=80,no markers] {16*exp(-x*x/2.2)};
\end{axis}
\end{tikzpicture}`,
  ),

  // ======================================================== QUÍMICA
  f(
    'benzene',
    'chemistry',
    'Benzeno',
    'Benzene',
    'anel aromatico organica estrutura molecula',
    [TIKZ, '\\usepackage{chemfig}'],
    String.raw`\begin{center}
\chemfig{*6(=-=-=-)}
\end{center}`,
  ),
  f(
    'water',
    'chemistry',
    'Água (H₂O)',
    'Water (H2O)',
    'molecula angulo ligacao covalente',
    [TIKZ, '\\usepackage{chemfig}'],
    String.raw`\begin{center}
\chemfig{H-[:-30]O-[:30]H}
\end{center}`,
  ),
  f(
    'methane',
    'chemistry',
    'Metano (CH₄)',
    'Methane (CH4)',
    'hidrocarboneto tetraedrica organica',
    [TIKZ, '\\usepackage{chemfig}'],
    String.raw`\begin{center}
\chemfig{C(-[2]H)(-[4]H)(-[6]H)-H}
\end{center}`,
  ),
  f(
    'ethanol',
    'chemistry',
    'Etanol',
    'Ethanol',
    'alcool organica hidroxila molecula',
    [TIKZ, '\\usepackage{chemfig}'],
    String.raw`\begin{center}
\chemfig{H-C(-[2]H)(-[6]H)-C(-[2]H)(-[6]H)-O-H}
\end{center}`,
  ),
  f(
    'acetic-acid',
    'chemistry',
    'Ácido acético',
    'Acetic acid',
    'carboxila acido organica',
    [TIKZ, '\\usepackage{chemfig}'],
    String.raw`\begin{center}
\chemfig{H_3C-C(=[2]O)-OH}
\end{center}`,
  ),
  f(
    'reaction-scheme',
    'chemistry',
    'Esquema de reação',
    'Reaction scheme',
    'equacao quimica seta combustao reagentes produtos',
    [TIKZ, '\\usepackage{chemfig}'],
    String.raw`\begin{center}
\schemestart
  2H$_2$ + O$_2$ \arrow{->[$\Delta$]} 2H$_2$O
\schemestop
\end{center}`,
  ),
  f(
    'orbitals',
    'chemistry',
    'Orbitais s e p',
    's and p orbitals',
    'atomico lobulos quantica eletron',
    [TIKZ],
    tp(
      String.raw`
\draw[thick,fill=blue!20] (0,0) circle (0.8);
\node[below] at (0,-1) {$s$};
\begin{scope}[xshift=3.2cm]
  \draw[thick,fill=red!25] (0,0) .. controls (0.9,0.4) and (0.9,1.8) .. (0,1.8) .. controls (-0.9,1.8) and (-0.9,0.4) .. (0,0);
  \draw[thick,fill=blue!25] (0,0) .. controls (0.9,-0.4) and (0.9,-1.8) .. (0,-1.8) .. controls (-0.9,-1.8) and (-0.9,-0.4) .. (0,0);
  \node[below] at (0,-2.1) {$p_z$};
\end{scope}
\begin{scope}[xshift=6.4cm]
  \draw[thick,fill=red!25] (0,0) .. controls (0.4,0.9) and (1.8,0.9) .. (1.8,0) .. controls (1.8,-0.9) and (0.4,-0.9) .. (0,0);
  \draw[thick,fill=blue!25] (0,0) .. controls (-0.4,0.9) and (-1.8,0.9) .. (-1.8,0) .. controls (-1.8,-0.9) and (-0.4,-0.9) .. (0,0);
  \node[below] at (0,-2.1) {$p_x$};
\end{scope}
`,
    ),
  ),
  f(
    'electron-shells',
    'chemistry',
    'Camadas eletrônicas',
    'Electron shells',
    'carbono configuracao eletronica atomo',
    [TIKZ],
    tp(
      String.raw`
\fill[red!70] (0,0) circle (0.35);
\node[white] at (0,0) {\small C};
\draw[gray] (0,0) circle (1);
\draw[gray] (0,0) circle (1.7);
\foreach \a in {0,180} \fill[blue] (\a:1) circle (0.09);
\foreach \a in {45,135,225,315} \fill[blue] (\a:1.7) circle (0.09);
\node[right] at (2,0) {2, 4};
`,
    ),
  ),
  f(
    'reaction-energy',
    'chemistry',
    'Perfil de energia de reação',
    'Reaction energy profile',
    'energia de ativacao entalpia cinetica complexo ativado',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[->,>=Stealth] (0,0) -- (0,4.2) node[above] {$E$};
\draw[->,>=Stealth] (0,0) -- (7,0) node[right] {coordenada de reação};
\draw[very thick,blue] (0,1.2) -- (1,1.2) .. controls (2,1.2) and (2.2,3.4) .. (3.3,3.4) .. controls (4.4,3.4) and (4.6,0.6) .. (5.6,0.6) -- (6.6,0.6);
\draw[<->,>=Stealth,red] (1.2,1.2) -- (1.2,3.35) node[midway,right] {$E_a$};
\draw[<->,>=Stealth,green!50!black] (6.2,1.2) -- (6.2,0.6) node[midway,right] {$\Delta H$};
\draw[dashed] (1,1.2) -- (6.2,1.2);
\node[above] at (0.6,1.2) {reagentes};
\node[above] at (6,0.6) {produtos};
`,
    ),
  ),
  f(
    'flask',
    'chemistry',
    'Erlenmeyer',
    'Erlenmeyer flask',
    'vidraria laboratorio frasco solucao',
    [TIKZ],
    tp(
      String.raw`
\draw[thick] (-0.5,2.2) -- (-0.5,1.6) -- (-1.6,0) -- (1.6,0) -- (0.5,1.6) -- (0.5,2.2);
\draw[thick] (-0.65,2.2) -- (0.65,2.2);
\fill[blue!30] (-1.2,0.5) -- (1.2,0.5) -- (1.6,0) -- (-1.6,0) -- cycle;
\draw[thick] (-1.6,0) -- (1.6,0);
\foreach \x/\y in {-0.4/0.9,0.3/1.3,0.1/0.8} \draw (\x,\y) circle (0.08);
`,
    ),
  ),

  // ======================================================== GERAL
  f(
    'flowchart',
    'general',
    'Fluxograma',
    'Flowchart',
    'processo decisao algoritmo inicio fim',
    [TIKZ, lib('shapes.geometric', 'arrows.meta', 'positioning')],
    tp(
      String.raw`
\node[draw,rounded corners,fill=green!15] (ini) {Início};
\node[draw,below=0.7cm of ini,fill=blue!10] (proc) {Processar dados};
\node[draw,diamond,aspect=2,below=0.7cm of proc,fill=yellow!20] (dec) {Válido?};
\node[draw,below left=0.8cm and 0.2cm of dec,fill=blue!10] (sim) {Salvar};
\node[draw,below right=0.8cm and 0.2cm of dec,fill=red!15] (nao) {Erro};
\node[draw,rounded corners,below=2.6cm of dec,fill=green!15] (fim) {Fim};
\draw[->,>=Stealth] (ini) -- (proc);
\draw[->,>=Stealth] (proc) -- (dec);
\draw[->,>=Stealth] (dec) -| node[near start,above] {sim} (sim);
\draw[->,>=Stealth] (dec) -| node[near start,above] {não} (nao);
\draw[->,>=Stealth] (sim) |- (fim);
\draw[->,>=Stealth] (nao) |- (fim);
`,
    ),
  ),
  f(
    'block-diagram',
    'general',
    'Diagrama de blocos (controle)',
    'Block diagram (control)',
    'realimentacao sistema entrada saida controlador',
    [TIKZ, lib('arrows.meta', 'positioning', 'calc')],
    tp(
      String.raw`
\node[circle,draw] (soma) {$+$};
\node[draw,right=1cm of soma,minimum width=1.6cm,minimum height=0.9cm] (c) {$C(s)$};
\node[draw,right=1cm of c,minimum width=1.6cm,minimum height=0.9cm] (g) {$G(s)$};
\draw[<-,>=Stealth] (soma) -- ++(-1.4,0) node[left] {$R(s)$};
\draw[->,>=Stealth] (soma) -- (c);
\draw[->,>=Stealth] (c) -- (g);
\draw[->,>=Stealth] (g) -- ++(1.6,0) coordinate (saida) node[right] {$Y(s)$};
\draw[->,>=Stealth] ($(g.east)+(0.8,0)$) -- ++(0,-1.3) -| node[near end,right] {$-$} (soma.south);
`,
    ),
  ),
  f(
    'timeline',
    'general',
    'Linha do tempo',
    'Timeline',
    'cronograma etapas marcos eventos',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[->,>=Stealth,very thick] (0,0) -- (10.4,0);
\foreach \x/\t/\d in {1/2021/Início,3.4/2023/Protótipo,5.8/2025/Testes,8.2/2026/Versão 1.0} {
  \fill (\x,0) circle (0.1);
  \node[above] at (\x,0.2) {\textbf{\t}};
  \node[below,text width=1.9cm,align=center] at (\x,-0.2) {\small \d};
}
`,
    ),
  ),
  f(
    'axes',
    'general',
    'Eixos cartesianos com grade',
    'Cartesian axes with grid',
    'plano x y coordenadas base',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[help lines,gray!40] (-3,-3) grid (3,3);
\draw[->,>=Stealth,thick] (-3.3,0) -- (3.5,0) node[right] {$x$};
\draw[->,>=Stealth,thick] (0,-3.3) -- (0,3.5) node[above] {$y$};
\foreach \i in {-3,-2,-1,1,2,3} {
  \draw (\i,0.07) -- (\i,-0.07) node[below] {\small $\i$};
  \draw (0.07,\i) -- (-0.07,\i) node[left] {\small $\i$};
}
`,
    ),
  ),
  f(
    'mindmap',
    'general',
    'Mapa mental',
    'Mind map',
    'ideias conceitos central ramos',
    [TIKZ, lib('mindmap')],
    tp(
      String.raw`
\path[mindmap,concept color=blue!60,text=white]
  node[concept] {Projeto}
  [clockwise from=0]
  child[concept color=green!60!black] { node[concept] {Dados} }
  child[concept color=orange] { node[concept] {Modelo} }
  child[concept color=red!70] { node[concept] {Análise} }
  child[concept color=purple] { node[concept] {Texto} };
`,
      '[mindmap,every node/.style={concept,font=\\small},root concept/.append style={concept color=blue!60,minimum size=2cm},level 1 concept/.append style={level distance=3.2cm,minimum size=1.5cm}]',
    ),
  ),
  f(
    'bar-chart',
    'general',
    'Gráfico de barras',
    'Bar chart',
    'colunas categorias comparacao dados',
    PGF,
    String.raw`\begin{tikzpicture}
\begin{axis}[ybar,symbolic x coords={A,B,C,D},xtick=data,ylabel={Valor},ymin=0,width=9cm,height=6cm,nodes near coords]
  \addplot[fill=blue!40] coordinates {(A,12) (B,19) (C,7) (D,15)};
\end{axis}
\end{tikzpicture}`,
  ),

  // ======================================================== 3D
  f(
    'cube',
    'threeD',
    'Cubo (arestas ocultas tracejadas)',
    'Cube (hidden edges dashed)',
    'solido geometria espacial hexaedro',
    [TIKZ],
    tp(
      String.raw`
\draw[dashed] (0,0,0) -- (2,0,0) (0,0,0) -- (0,2,0) (0,0,0) -- (0,0,2);
\draw[thick] (2,0,0) -- (2,2,0) -- (0,2,0);
\draw[thick] (0,0,2) -- (2,0,2) -- (2,2,2) -- (0,2,2) -- cycle;
\draw[thick] (2,0,0) -- (2,0,2) (2,2,0) -- (2,2,2) (0,2,0) -- (0,2,2);
`,
      ISO,
    ),
    true,
  ),
  f(
    'cuboid',
    'threeD',
    'Paralelepípedo',
    'Cuboid',
    'caixa prisma retangular volume',
    [TIKZ],
    tp(
      String.raw`
\draw[dashed] (0,0,0) -- (3,0,0) (0,0,0) -- (0,2,0) (0,0,0) -- (0,0,1.5);
\draw[thick] (3,0,0) -- (3,2,0) -- (0,2,0);
\draw[thick] (0,0,1.5) -- (3,0,1.5) -- (3,2,1.5) -- (0,2,1.5) -- cycle;
\draw[thick] (3,0,0) -- (3,0,1.5) (3,2,0) -- (3,2,1.5) (0,2,0) -- (0,2,1.5);
\node[below] at (1.5,0,1.5) {$a$};
`,
      ISO,
    ),
    true,
  ),
  f(
    'axes-3d',
    'threeD',
    'Eixos x, y, z',
    'x, y, z axes',
    'sistema de coordenadas cartesiano espaco ponto',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[->,>=Stealth,thick] (0,0,0) -- (3.2,0,0) node[below left] {$x$};
\draw[->,>=Stealth,thick] (0,0,0) -- (0,3.2,0) node[below right] {$y$};
\draw[->,>=Stealth,thick] (0,0,0) -- (0,0,3.2) node[above] {$z$};
\fill[red] (2,2,1.5) circle (0.06) node[above right] {$P(x,y,z)$};
\draw[dashed] (2,2,1.5) -- (2,2,0) -- (2,0,0) (2,2,0) -- (0,2,0);
\draw[dashed] (2,2,1.5) -- (0,0,1.5);
`,
      ISO,
    ),
    true,
  ),
  f(
    'vector-3d',
    'threeD',
    'Vetor em coordenadas esféricas',
    'Vector in spherical coordinates',
    'theta phi componentes raio posicao',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[->,>=Stealth] (0,0,0) -- (3,0,0) node[below left] {$x$};
\draw[->,>=Stealth] (0,0,0) -- (0,3,0) node[below right] {$y$};
\draw[->,>=Stealth] (0,0,0) -- (0,0,3) node[above] {$z$};
\draw[->,>=Stealth,very thick,red] (0,0,0) -- (1.8,1.8,2) node[above right] {$\vec r$};
\draw[dashed] (1.8,1.8,2) -- (1.8,1.8,0) -- (0,0,0);
\draw[dashed] (1.8,0,0) -- (1.8,1.8,0) -- (0,1.8,0);
\draw[blue] (0,0,0.9) arc (90:55:0.9);
\node[blue] at (0.1,0.1,1.25) {$\theta$};
\draw[green!50!black] (0.8,0,0) to[bend right=20] (0.6,0.6,0);
\node[green!50!black] at (1.05,0.3,0) {$\varphi$};
`,
      ISO,
    ),
    true,
  ),
  f(
    'sphere',
    'threeD',
    'Esfera',
    'Sphere',
    'globo meridiano equador raio superficie',
    [TIKZ],
    tp(
      String.raw`
\shade[ball color=blue!30] (0,0) circle (2);
\draw[thick] (0,0) circle (2);
\draw[dashed] (-2,0) arc (180:360:2 and 0.6);
\draw (-2,0) arc (180:0:2 and 0.6);
\draw[dashed] (0,-2) arc (-90:90:0.6 and 2);
\draw (0,2) arc (90:270:0.6 and 2);
\draw[->,thick] (0,0) -- (1.41,1.41) node[midway,above left] {$R$};
\fill (0,0) circle (0.04);
`,
    ),
    true,
  ),
  f(
    'cylinder',
    'threeD',
    'Cilindro',
    'Cylinder',
    'solido de revolucao raio altura',
    [TIKZ],
    tp(
      String.raw`
\draw[thick] (-1.5,0) -- (-1.5,3) (1.5,0) -- (1.5,3);
\draw[thick] (-1.5,0) arc (180:360:1.5 and 0.5);
\draw[dashed] (-1.5,0) arc (180:0:1.5 and 0.5);
\draw[thick,fill=blue!15] (0,3) ellipse (1.5 and 0.5);
\draw[<->] (1.8,0) -- (1.8,3) node[midway,right] {$h$};
\draw[->] (0,3) -- (1.5,3) node[midway,below] {$r$};
`,
    ),
    true,
  ),
  f(
    'cone',
    'threeD',
    'Cone',
    'Cone',
    'solido de revolucao geratriz raio altura',
    [TIKZ],
    tp(
      String.raw`
\draw[thick] (-1.6,0) -- (0,3.4) -- (1.6,0);
\draw[thick] (-1.6,0) arc (180:360:1.6 and 0.55);
\draw[dashed] (-1.6,0) arc (180:0:1.6 and 0.55);
\draw[dashed] (0,0) -- (0,3.4) node[midway,left] {$h$};
\draw[->] (0,0) -- (1.6,0) node[midway,above] {$r$};
\node[right] at (0.9,1.8) {$g$};
`,
    ),
    true,
  ),
  f(
    'plane-normal',
    'threeD',
    'Plano e vetor normal',
    'Plane and normal vector',
    'geometria analitica superficie ortogonal',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\fill[blue!15,opacity=0.8] (-2,-2,0) -- (2,-2,0) -- (2,2,0) -- (-2,2,0) -- cycle;
\draw[blue!60] (-2,-2,0) -- (2,-2,0) -- (2,2,0) -- (-2,2,0) -- cycle;
\fill (0,0,0) circle (0.05);
\draw[->,>=Stealth,very thick,red] (0,0,0) -- (0,0,2.4) node[above] {$\vec n$};
\draw[->,>=Stealth,thick,green!50!black] (0,0,0) -- (1.4,0.8,0) node[right] {$\vec v$};
\node at (-1.6,1.6,0) {$\pi$};
`,
      ISO,
    ),
    true,
  ),
  f(
    'cubic-lattice',
    'threeD',
    'Rede cúbica simples',
    'Simple cubic lattice',
    'cristal celula unitaria solido pontos parametro de rede',
    [TIKZ],
    tp(
      String.raw`
\foreach \x in {0,1.5,3} \foreach \y in {0,1.5,3} \foreach \z in {0,1.5,3} {
  \fill[blue!60] (\x,\y,\z) circle (0.09);
}
\draw[gray] (0,0,0) -- (3,0,0) -- (3,3,0) -- (0,3,0) -- cycle;
\draw[gray] (0,0,3) -- (3,0,3) -- (3,3,3) -- (0,3,3) -- cycle;
\draw[gray] (0,0,0) -- (0,0,3) (3,0,0) -- (3,0,3) (3,3,0) -- (3,3,3) (0,3,0) -- (0,3,3);
\draw[<->] (0,-0.3,3) -- (1.5,-0.3,3) node[midway,below] {$a$};
`,
      ISO,
    ),
    true,
  ),
  f(
    'fcc-cell',
    'threeD',
    'Célula cúbica de faces centradas (FCC)',
    'Face-centred cubic cell (FCC)',
    'cristal metal atomos empacotamento celula unitaria',
    [TIKZ],
    tp(
      String.raw`
\draw[gray,dashed] (0,0,0) -- (3,0,0) (0,0,0) -- (0,3,0) (0,0,0) -- (0,0,3);
\draw[gray] (3,0,0) -- (3,3,0) -- (0,3,0) (0,0,3) -- (3,0,3) -- (3,3,3) -- (0,3,3) -- cycle (3,0,0) -- (3,0,3) (3,3,0) -- (3,3,3) (0,3,0) -- (0,3,3);
\foreach \x in {0,3} \foreach \y in {0,3} \foreach \z in {0,3} \fill[blue!70] (\x,\y,\z) circle (0.16);
\foreach \p in {(1.5,1.5,0),(1.5,1.5,3),(1.5,0,1.5),(1.5,3,1.5),(0,1.5,1.5),(3,1.5,1.5)} \fill[red!70] \p circle (0.16);
`,
      ISO,
    ),
    true,
  ),
  f(
    'brillouin-sc',
    'threeD',
    'Zona de Brillouin cúbica simples',
    'Simple-cubic Brillouin zone',
    'espaco reciproco pontos de alta simetria gamma x m r k-path',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[gray,dashed] (-1.5,-1.5,-1.5) -- (1.5,-1.5,-1.5) (-1.5,-1.5,-1.5) -- (-1.5,1.5,-1.5) (-1.5,-1.5,-1.5) -- (-1.5,-1.5,1.5);
\draw[thick] (1.5,-1.5,-1.5) -- (1.5,1.5,-1.5) -- (-1.5,1.5,-1.5);
\draw[thick] (-1.5,-1.5,1.5) -- (1.5,-1.5,1.5) -- (1.5,1.5,1.5) -- (-1.5,1.5,1.5) -- cycle;
\draw[thick] (1.5,-1.5,-1.5) -- (1.5,-1.5,1.5) (1.5,1.5,-1.5) -- (1.5,1.5,1.5) (-1.5,1.5,-1.5) -- (-1.5,1.5,1.5);
\draw[->,>=Stealth,gray] (0,0,0) -- (2.3,0,0) node[below left] {$k_x$};
\draw[->,>=Stealth,gray] (0,0,0) -- (0,2.3,0) node[below right] {$k_y$};
\draw[->,>=Stealth,gray] (0,0,0) -- (0,0,2.3) node[above] {$k_z$};
\draw[very thick,red] (0,0,0) -- (1.5,0,0) -- (1.5,1.5,0) -- (1.5,1.5,1.5) -- (0,0,0);
\foreach \p/\n/\d in {(0,0,0)/{$\Gamma$}/below,(1.5,0,0)/{$X$}/below,(1.5,1.5,0)/{$M$}/right,(1.5,1.5,1.5)/{$R$}/above} {
  \fill[blue] \p circle (0.07) node[\d] {\n};
}
`,
      ISO,
    ),
    true,
  ),
  f(
    'bloch-sphere',
    'threeD',
    'Esfera de Bloch',
    'Bloch sphere',
    'qubit quantica estado superposicao computacao quantica',
    [TIKZ, lib('arrows.meta')],
    tp(
      String.raw`
\draw[thick] (0,0) circle (2);
\draw[dashed] (-2,0) arc (180:360:2 and 0.65);
\draw (-2,0) arc (180:0:2 and 0.65);
\draw[->,>=Stealth] (0,0) -- (0,2.6) node[above] {$|0\rangle$};
\draw[->,>=Stealth] (0,0) -- (0,-2.4) node[below] {$|1\rangle$};
\draw[->,>=Stealth] (0,0) -- (2.4,-0.4) node[right] {$x$};
\draw[->,>=Stealth] (0,0) -- (-1.1,-0.9) node[below left] {$y$};
\draw[->,>=Stealth,very thick,red] (0,0) -- (1.2,1.5) node[above right] {$|\psi\rangle$};
\draw[dashed,red] (1.2,1.5) -- (1.2,-0.4) -- (0,0);
\draw (0,0.9) arc (90:52:0.9) node[midway,above right] {$\theta$};
\fill (0,0) circle (0.04);
`,
    ),
    true,
  ),
  f(
    'surface-sincos',
    'threeD',
    'Superfície z = sen x · cos y',
    'Surface z = sin x cos y',
    'grafico 3d funcao de duas variaveis pgfplots malha',
    PGF,
    String.raw`\begin{tikzpicture}
\begin{axis}[xlabel={$x$},ylabel={$y$},zlabel={$z$},width=9cm,view={50}{30},colormap/viridis]
  \addplot3[surf,domain=0:360,domain y=0:360,samples=30,samples y=30] {sin(x)*cos(y)};
\end{axis}
\end{tikzpicture}`,
    true,
  ),
  f(
    'paraboloid',
    'threeD',
    'Paraboloide z = x² + y²',
    'Paraboloid z = x² + y²',
    'superficie quadrica minimo pgfplots',
    PGF,
    String.raw`\begin{tikzpicture}
\begin{axis}[xlabel={$x$},ylabel={$y$},zlabel={$z$},width=9cm,view={45}{25},colormap/hot]
  \addplot3[surf,domain=-2:2,domain y=-2:2,samples=25] {x^2+y^2};
\end{axis}
\end{tikzpicture}`,
    true,
  ),
  f(
    'helix',
    'threeD',
    'Hélice (partícula em campo B)',
    'Helix (particle in a B field)',
    'trajetoria espiral movimento helicoidal parametrica',
    PGF,
    String.raw`\begin{tikzpicture}
\begin{axis}[xlabel={$x$},ylabel={$y$},zlabel={$z$},width=9cm,view={55}{25}]
  \addplot3[blue,very thick,domain=0:6*pi,samples=150,samples y=0] ({cos(deg(x))},{sin(deg(x))},{x/6});
\end{axis}
\end{tikzpicture}`,
    true,
  ),
  f(
    'torus',
    'threeD',
    'Toro',
    'Torus',
    'superficie parametrica topologia rosca pgfplots',
    PGF,
    String.raw`\begin{tikzpicture}
\begin{axis}[hide axis,width=9cm,view={50}{35},colormap/cool]
  \addplot3[surf,domain=0:360,domain y=0:360,samples=30,samples y=20,z buffer=sort]
    ({(2+0.8*cos(y))*cos(x)},{(2+0.8*cos(y))*sin(x)},{0.8*sin(y)});
\end{axis}
\end{tikzpicture}`,
    true,
  ),
  f(
    'quiver-3d',
    'threeD',
    'Campo vetorial 3D',
    '3D vector field',
    'setas campo eletrico gradiente quiver pgfplots',
    PGF,
    String.raw`\begin{tikzpicture}
\begin{axis}[xlabel={$x$},ylabel={$y$},zlabel={$z$},width=9cm,view={50}{30}]
  \addplot3[blue,-stealth,quiver={u={-y/3},v={x/3},w=0.15},samples=6,domain=-1:1,domain y=-1:1] {0};
\end{axis}
\end{tikzpicture}`,
    true,
  ),
];

export const galleryById = (id: string): GalleryFigure | undefined =>
  GALLERY.find((g) => g.id === id);

const strip = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Filtra a galeria por categoria e texto (nome em pt/en e palavras-chave, sem acento). */
export function searchGallery(query: string, category?: GalleryCategory | 'all'): GalleryFigure[] {
  const words = strip(query).split(/\s+/).filter(Boolean);
  return GALLERY.filter((g) => {
    if (category && category !== 'all' && g.category !== category) return false;
    const hay = strip(`${g.pt} ${g.en} ${g.keywords} ${g.id}`);
    return words.every((w) => hay.includes(w));
  });
}

/** O que enviar ao editor: o código e o preâmbulo, para o editor completar o que faltar. */
export function galleryInsertion(g: GalleryFigure): { text: string; preamble: string[] } {
  return { text: g.code, preamble: g.preamble };
}
