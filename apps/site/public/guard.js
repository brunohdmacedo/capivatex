// Anti-clickjacking: a CSP em <meta> ignora frame-ancestors, então a página só aparece fora de iframes.
if (window.top === window.self) document.documentElement.classList.add('top');
