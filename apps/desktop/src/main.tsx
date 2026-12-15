import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CapivaTeXApp } from 'capivatex-ui';
import 'capivatex-ui/styles.css';
import { createTauriPlatform } from './platform';

const platform = createTauriPlatform();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CapivaTeXApp platform={platform} />
  </StrictMode>,
);
