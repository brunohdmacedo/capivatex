import { useEffect, useState } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';
import { useApp, useMediaQuery, useT } from '../context';
import { cn } from '../lib/cn';
import { EditorPane } from './EditorPane';
import { OutlinePanel } from './OutlinePanel';
import { SidePane } from './SidePane';
import { LogPanel } from './LogPanel';
import { PdfViewer } from './PdfViewer';
import { StatusBar } from './StatusBar';
import { Toolbar } from './Toolbar';

type MobileTab = 'files' | 'editor' | 'pdf' | 'logs';

const handle =
  'w-1 bg-border/60 transition-colors hover:bg-primary/60 data-[separator=active]:bg-primary';
const handleH =
  'h-1 bg-border/60 transition-colors hover:bg-primary/60 data-[separator=active]:bg-primary';

export function Workspace({ dark }: { dark: boolean }) {
  const t = useT();
  const pdfData = useApp((s) => s.pdfData);
  const pdfHighlight = useApp((s) => s.pdfHighlight);
  const syncToSourceAction = useApp((s) => s.syncToSource);
  const status = useApp((s) => s.compileStatus);
  const errorCount = useApp((s) => s.entries.filter((e) => e.severity === 'error').length);
  const viewMode = useApp((s) => s.settings.viewMode);
  const mobile = useMediaQuery('(max-width: 767px)');
  const [logsOpen, setLogsOpen] = useState(false);
  const [tab, setTab] = useState<MobileTab>('editor');

  // No celular, cada sincronização leva à aba correspondente.
  const syncToSource = (page: number, x: number, y: number) => {
    void syncToSourceAction(page, x, y).then(() => mobile && setTab('editor'));
  };
  useEffect(() => {
    if (mobile && pdfHighlight) setTab('pdf');
  }, [mobile, pdfHighlight]);

  // Abre o log automaticamente quando a compilação falha.
  useEffect(() => {
    if (status === 'error' && errorCount > 0) setLogsOpen(true);
  }, [status, errorCount]);

  if (mobile) {
    const tabs: MobileTab[] = ['files', 'editor', 'pdf', 'logs'];
    return (
      <div className="flex h-full flex-col">
        <Toolbar />
        <main className="min-h-0 flex-1">
          {tab === 'files' && <SidePane />}
          {tab === 'editor' && <EditorPane dark={dark} />}
          {tab === 'pdf' && (
            <PdfViewer data={pdfData} highlight={pdfHighlight} onSyncToSource={syncToSource} />
          )}
          {tab === 'logs' && <LogPanel onClose={() => setTab('editor')} />}
        </main>
        <nav className="grid h-12 shrink-0 grid-cols-4 border-t border-border bg-panel pb-[env(safe-area-inset-bottom)]">
          {tabs.map((k) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={cn(
                'text-sm transition-colors',
                tab === k ? 'font-semibold text-primary' : 'text-muted-foreground',
              )}
            >
              {t(k)}
            </button>
          ))}
        </nav>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <Toolbar />
      <Group orientation="horizontal" className="min-h-0 flex-1" key={viewMode}>
        {viewMode !== 'pdf' && (
          <>
            <Panel id="files" defaultSize="16" minSize="10" collapsible>
              <div className="flex h-full flex-col">
                <div className="min-h-0 flex-1">
                  <SidePane />
                </div>
                <OutlinePanel />
              </div>
            </Panel>
            <Separator className={handle} />
            <Panel id="center" defaultSize={viewMode === 'code' ? '84' : '42'} minSize="20">
              <Group orientation="vertical">
                <Panel id="editor" minSize="20">
                  <EditorPane dark={dark} />
                </Panel>
                {logsOpen && (
                  <>
                    <Separator className={handleH} />
                    <Panel id="logs" defaultSize="32" minSize="12">
                      <LogPanel onClose={() => setLogsOpen(false)} />
                    </Panel>
                  </>
                )}
              </Group>
            </Panel>
          </>
        )}
        {viewMode === 'split' && <Separator className={handle} />}
        {viewMode !== 'code' && (
          <Panel id="pdf" defaultSize={viewMode === 'pdf' ? '100' : '42'} minSize="15">
            <PdfViewer data={pdfData} highlight={pdfHighlight} onSyncToSource={syncToSource} />
          </Panel>
        )}
      </Group>
      <StatusBar onToggleLogs={() => setLogsOpen((o) => !o)} />
    </div>
  );
}
