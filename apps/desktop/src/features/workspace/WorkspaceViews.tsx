import { useEffect } from 'react';
import { Box, GitFork } from 'lucide-react';
import { useStudioStore } from '../../stores/useStudioStore';
import { Link } from 'react-router-dom';
import { Lab3DWorkspace } from '../../scene3d/Lab3DWorkspace';
import { Circuit2DEditor } from '../circuit/Circuit2DEditor';
import { FirmwareIDEWorkspace } from '../firmware/FirmwareIDEWorkspace';
import { SimulationDebuggerWorkspace } from '../simulation/SimulationDebuggerWorkspace';

function NoProjectEmptyState({ title }: { title: string }) {
  const loadSandboxWorkspace = useStudioStore((s) => s.loadSandboxWorkspace);
  return (
    <div className="mx-auto max-w-xl rounded-lg border border-dashed border-slate-300 bg-white/70 p-8 text-center dark:border-slate-700 dark:bg-slate-900/50">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mt-2 text-xs text-slate-500">
        Open an existing portable project, create a new Arduino Uno project, or explore the pre-wired Arduino Uno + Breadboard + LED + Resistor 3D sandbox.
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={loadSandboxWorkspace}
          className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
        >
          Open 3D Blink Sandbox
        </button>
        <Link
          to="/new-project"
          className="rounded bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
        >
          New Project
        </Link>
        <Link
          to="/"
          className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
        >
          Go to Dashboard
        </Link>
      </div>
    </div>
  );
}

export function Lab3DView() {
  const { activeWorkspace } = useStudioStore();
  if (!activeWorkspace) return <NoProjectEmptyState title="3D Electronics Laboratory" />;

  return (
    <div className="flex h-full flex-col space-y-2">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-base font-bold">
            <Box className="h-4 w-4 text-cyan-500" />
            3D Electronics Laboratory — {activeWorkspace.project.name}
          </h1>
        </div>
        <div className="font-mono text-[11px] text-slate-500">
          {activeWorkspace.circuit.components.length} components • {activeWorkspace.circuit.connections.length} wires
        </div>
      </div>

      <div className="min-h-0 flex-1">
        <Lab3DWorkspace />
      </div>
    </div>
  );
}

export function Circuit2DView() {
  const { activeWorkspace } = useStudioStore();
  if (!activeWorkspace) return <NoProjectEmptyState title="2D Circuit Designer" />;

  return (
    <div className="flex h-full flex-col space-y-2">
      <div className="flex items-center justify-between">
        <h1 className="flex items-center gap-2 text-base font-bold">
          <GitFork className="h-4 w-4 text-cyan-500" />
          2D Circuit Designer — {activeWorkspace.project.name}
        </h1>
        <span className="font-mono text-[11px] text-slate-500">
          Synchronized live with 3D Laboratory
        </span>
      </div>
      <div className="min-h-0 flex-1">
        <Circuit2DEditor />
      </div>
    </div>
  );
}

export function FirmwareEditorView() {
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
    simState,
    refreshFirmwareFiles,
    selectFirmwareFile,
    createFirmwareFile,
    updateFirmwareEntryContent,
    saveActiveProject,
    compileActiveFirmware,
    sendSerialInput,
    clearSerialOutput,
  } = useStudioStore();

  useEffect(() => {
    if (activeWorkspace) {
      void refreshFirmwareFiles();
    }
  }, [activeWorkspace?.rootPath, refreshFirmwareFiles]);

  if (!activeWorkspace) return <NoProjectEmptyState title="Firmware IDE" />;

  return (
    <div className="h-full">
      <FirmwareIDEWorkspace
        projectName={activeWorkspace.project.name}
        boardFqbn={activeWorkspace.project.board.fqbn}
        theme={theme}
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
        onSave={() => void saveActiveProject()}
        onCompile={() => void compileActiveFirmware()}
        onSendSerial={(text) => void sendSerialInput(text)}
        onClearSerial={clearSerialOutput}
      />
    </div>
  );
}

export function SimulationDebuggerView() {
  const {
    activeWorkspace,
    simMode,
    simState,
    simTimeUs,
    simCycles,
    simGpio,
    simPeripherals,
    serialOutput,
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

  if (!activeWorkspace) return <NoProjectEmptyState title="Simulation Debugger" />;

  return (
    <div className="h-full">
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
    </div>
  );
}
