import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CapivaTeXApp } from 'capivatex-ui';
import 'capivatex-ui/styles.css';
import { handleOAuthPopup } from './oauth';
import { createWebPlatform } from './platform';

// Janela de autorização do Drive voltando do Google: entrega o código e fecha.
if (!handleOAuthPopup()) await start();

async function start() {
  const root = createRoot(document.getElementById('root')!);
  const platform = await createWebPlatform();
  if (platform.storage === 'memory') {
    console.warn('CapivaTeX: sem armazenamento persistente; os projetos somem ao fechar a aba.');
  }
  root.render(
    <StrictMode>
      <CapivaTeXApp platform={platform} />
    </StrictMode>,
  );
}
