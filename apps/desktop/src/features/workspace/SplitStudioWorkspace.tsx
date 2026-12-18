import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Box, Columns2, FileCode2, GitFork, Terminal } from 'lucide-react';
import { Lab3DWorkspace } from '../../scene3d/Lab3DWorkspace';
import { Circuit2DEditor } from '../circuit/Circuit2DEditor';
import { FirmwareIDEWorkspace } from '../firmware/FirmwareIDEWorkspace';
import { TemplateGalleryModal } from '../firmware/TemplateGalleryModal';
import { SimulationDebuggerWorkspace } from '../simulation/SimulationDebuggerWorkspace';
import { useStudioStore } from '../../stores/useStudioStore';

export type SplitLayoutMode =
  | 'code-3d'
  | 'code-2d'
  | '3d-debugger'
  | 'full-3d'
  | 'full-2d'
  | 'full-code'
  | 'full-debugger';

const LAYOUT_OPTIONS: Array<{
  id: SplitLayoutMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'code-3d', label: 'Code + 3D', icon: Columns2 },
  { id: 'code-2d', label: 'Code + 2D', icon: GitFork },
  { id: '3d-debugger', label: '3D + Sim', icon: Terminal },
  { id: 'full-3d', label: '3D Only', icon: Box },
  { id: 'full-2d', label: '2D Only', icon: GitFork },
  { id: 'full-code', label: 'Code Only', icon: FileCode2 },
];

export function SplitStudioWorkspace({
  initialLayout = 'code-3d',
}: {
  initialLayout?: SplitLayoutMode;
}) {
  const {
    activeWorkspace,
    theme,
    isDirty,
    firmwareFiles,
    activeFirmwareFile,
    isCompiling,
    compileSucceeded,
    buildOutput,
    compilerDiagnostics,
    serialOutput,
    simMode,
    simState,
    simTimeUs,
    simCycles,
    simGpio,
    simPeripherals,
    refreshFirmwareFiles,
    selectFirmwareFile,
    createFirmwareFile,
    updateFirmwareEntryContent,
    applyFirmwareTemplate,
    saveActiveProject,
    compileActiveFirmware,
    setSimMode,
    startActiveSimulation,
    pauseSimulation,
    resumeSimulation,
    stopSimulation,
    resetSimulation,
    sendSerialInput,
    clearSerialOutput,
    injectPeripheralInput,
  } = useStudioStore();

  const [layout, setLayout] = useState<SplitLayoutMode>(initialLayout);
  const [splitPercent, setSplitPercent] = useState<number>(46);
  const [templateGalleryOpen, setTemplateGalleryOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    setLayout(initialLayout);
  }, [initialLayout]);

  useEffect(() => {
    if (activeWorkspace) {
      void refreshFirmwareFiles();
    }
  }, [activeWorkspace?.rootPath, refreshFirmwareFiles]);

  const onPointerMove = useCallback((e: PointerEvent) => {
    if (!draggingRef.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((e.clientX - rect.left) / rect.width) * 100;
    setSplitPercent(Math.max(25, Math.min(75, Math.round(pct * 10) / 10)));
  }, []);

  const onPointerUp = useCallback(() => {
    draggingRef.current = false;
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  }, []);

  useEffect(() => {
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [onPointerMove, onPointerUp]);

  if (!activeWorkspace) return null;

  const renderCodePane = () => (
    <FirmwareIDEWorkspace
      projectName={activeWorkspace.project.name}
      boardFqbn={activeWorkspace.project.board.fqbn}
      theme={theme === 'light' ? 'light' : 'dark'}
      files={
        firmwareFiles.length > 0
          ? firmwareFiles
          : [
              {
                relativePath: activeWorkspace.project.firmware.entryFile,
                name: activeWorkspace.project.firmware.entryFile.split('/').pop() ?? 'main.cpp',
                sizeBytes: activeWorkspace.firmwareEntryContent.length,
              },
            ]
      }
      activeFilePath={activeFirmwareFile || activeWorkspace.project.firmware.entryFile}
      code={activeWorkspace.firmwareEntryContent}
      isDirty={isDirty}
      isCompiling={isCompiling}
      compileSucceeded={compileSucceeded}
      buildOutput={buildOutput}
      diagnostics={compilerDiagnostics}
      serialOutput={serialOutput}
      serialBaudRate={activeWorkspace.project.simulation.serialBaudRate}
      isSimRunning={simState === 'running'}
      onSelectFile={(p) => void selectFirmwareFile(p)}
      onCreateFile={(name) => void createFirmwareFile(name)}
      onChangeCode={updateFirmwareEntryContent}
      onApplyTemplate={(tpl, includeCircuit) =>
        applyFirmwareTemplate(tpl.name, tpl.code, includeCircuit ? tpl.circuit : undefined)
      }
      onSave={() => void saveActiveProject()}
      onCompile={() => void compileActiveFirmware()}
      onSendSerial={(text) => void sendSerialInput(text)}
      onClearSerial={clearSerialOutput}
    />
  );

  const renderDebuggerPane = () => (
    <SimulationDebuggerWorkspace
      projectName={activeWorkspace.project.name}
      boardName={activeWorkspace.project.board.componentId}
      mcu={activeWorkspace.project.board.mcu}
      clockHz={activeWorkspace.project.board.clockHz}
      engineId={activeWorkspace.project.simulation.preferredEngine}
      mode={simMode}
      sessionState={simState}
      simTimeUs={simTimeUs}
      cycles={simCycles}
      gpio={simGpio}
      peripherals={simPeripherals}
      components={activeWorkspace.circuit.components.map((c) => ({
        instanceId: c.instanceId,
        componentId: c.componentId,
        label: c.label,
      }))}
      serialOutput={serialOutput}
      serialBaudRate={activeWorkspace.project.simulation.serialBaudRate}
      onChangeMode={setSimMode}
      onStart={() => void startActiveSimulation()}
      onPause={() => void pauseSimulation()}
      onResume={() => void resumeSimulation()}
      onStop={() => void stopSimulation()}
      onReset={() => void resetSimulation()}
      onSendSerial={(text) => void sendSerialInput(text)}
      onClearSerial={clearSerialOutput}
      onInjectInput={(id, type, val) => void injectPeripheralInput(id, type, val)}
    />
  );

  const isSplit = layout === 'code-3d' || layout === 'code-2d' || layout === '3d-debugger';

  return (
    <div className="flex h-full flex-col space-y-2">
      {/* Unified Studio Layout Switcher Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {activeWorkspace.project.name}
          </h1>
          <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {activeWorkspace.circuit.components.length} parts • {activeWorkspace.circuit.connections.length} wires
          </span>
          <button
            type="button"
            onClick={() => setTemplateGalleryOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-700 transition hover:bg-cyan-500/20 dark:text-cyan-300"
            title="Load a sample template with both C++ code and pre-wired circuit diagram"
          >
            <BookOpen className="h-3.5 w-3.5" />
            Templates (Code + Circuit)
          </button>
        </div>

        <div
          role="group"
          aria-label="Workspace Split Layout"
          className="flex flex-wrap items-center gap-1 rounded-md border border-slate-300 bg-white p-0.5 dark:border-slate-800 dark:bg-slate-900"
        >
          {LAYOUT_OPTIONS.map((opt) => {
            const active = layout === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLayout(opt.id)}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-cyan-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <opt.icon className="h-3 w-3" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Single or Resizable Split Viewport */}
      <div ref={containerRef} className="flex min-h-0 flex-1 overflow-hidden">
        {isSplit ? (
          <>
            <div
              style={{ width: `${splitPercent}%` }}
              className="min-h-0 min-w-0 h-full overflow-hidden pr-1"
            >
              {layout === '3d-debugger' ? <Lab3DWorkspace compact /> : renderCodePane()}
            </div>

            {/* Draggable Vertical Splitter */}
            <div
              role="separator"
              aria-orientation="vertical"
              title="Drag to resize panes"
              onPointerDown={() => {
                draggingRef.current = true;
                document.body.style.cursor = 'col-resize';
                document.body.style.userSelect = 'none';
              }}
              className="group flex w-2 shrink-0 cursor-col-resize items-center justify-center"
            >
              <div className="h-12 w-1 rounded-full bg-slate-300 transition-colors group-hover:bg-cyan-500 dark:bg-slate-700" />
            </div>

            <div
              style={{ width: `${100 - splitPercent}%` }}
              className="min-h-0 min-w-0 h-full overflow-hidden pl-1"
            >
              {layout === 'code-3d' && <Lab3DWorkspace compact />}
              {layout === 'code-2d' && <Circuit2DEditor />}
              {layout === '3d-debugger' && renderDebuggerPane()}
            </div>
          </>
        ) : (
          <div className="min-h-0 min-w-0 flex-1 h-full overflow-hidden">
            {layout === 'full-3d' && <Lab3DWorkspace />}
            {layout === 'full-2d' && <Circuit2DEditor />}
            {layout === 'full-code' && renderCodePane()}
            {layout === 'full-debugger' && renderDebuggerPane()}
          </div>
        )}
      </div>
      <TemplateGalleryModal
        open={templateGalleryOpen}
        lightMode={theme === 'light'}
        onClose={() => setTemplateGalleryOpen(false)}
        onApplyTemplate={(tpl, includeCircuit) =>
          applyFirmwareTemplate(tpl.name, tpl.code, includeCircuit ? tpl.circuit : undefined)
        }
      />
    </div>
  );
}
