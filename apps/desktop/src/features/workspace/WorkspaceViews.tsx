import { Box, FileCode2, GitFork, Save, Terminal } from 'lucide-react';
import { useStudioStore } from '../../stores/useStudioStore';
import { Link } from 'react-router-dom';
import { Lab3DWorkspace } from '../../scene3d/Lab3DWorkspace';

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
  const { activeWorkspace, validationIssues } = useStudioStore();
  if (!activeWorkspace) return <NoProjectEmptyState title="2D Circuit Designer" />;

  return (
    <div className="space-y-4">
      <h1 className="flex items-center gap-2 text-lg font-bold">
        <GitFork className="h-5 w-5 text-cyan-500" />
        2D Circuit Designer (Canonical Model)
      </h1>
      <p className="text-xs text-slate-500">
        Synchronized with 3D Laboratory through <code className="font-mono">@nextgen/circuit-schema</code>. Interactive React Flow wiring activates in Phase 3.
      </p>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-300 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Netlist & Connections ({activeWorkspace.circuit.connections.length})
          </div>
          {activeWorkspace.circuit.connections.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">No wires connected yet.</p>
          ) : (
            <ul className="mt-2 space-y-1 font-mono text-xs">
              {activeWorkspace.circuit.connections.map((conn) => (
                <li key={conn.connectionId}>
                  {conn.from.instanceId}.{conn.from.pinId} → {conn.to.instanceId}.{conn.to.pinId}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-lg border border-slate-300 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Live Structural Validation ({validationIssues.length})
          </div>
          {validationIssues.length === 0 ? (
            <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">
              Circuit structure valid.
            </p>
          ) : (
            <ul className="mt-2 space-y-1 text-xs text-amber-600 dark:text-amber-300">
              {validationIssues.map((v, i) => (
                <li key={`${v.code}-${i}`}>{v.message}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export function FirmwareEditorView() {
  const { activeWorkspace, isDirty, updateFirmwareEntryContent, saveActiveProject } =
    useStudioStore();
  if (!activeWorkspace) return <NoProjectEmptyState title="Firmware IDE" />;

  return (
    <div className="flex h-full flex-col space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold">
            <FileCode2 className="h-5 w-5 text-cyan-500" />
            Firmware Editor — <span className="font-mono text-sm">{activeWorkspace.project.firmware.entryFile}</span>
          </h1>
          <p className="text-xs text-slate-500">
            Saves atomically to disk via Rust. Offline Monaco Editor + external <code className="font-mono">arduino-cli</code> compilation integrates in Phase 4.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void saveActiveProject()}
          disabled={!isDirty}
          className="inline-flex items-center gap-1.5 rounded bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-40"
        >
          <Save className="h-3.5 w-3.5" />
          Save Firmware
        </button>
      </div>

      <textarea
        value={activeWorkspace.firmwareEntryContent}
        onChange={(e) => updateFirmwareEntryContent(e.target.value)}
        spellCheck={false}
        aria-label="Firmware Source Editor"
        className="min-h-[340px] flex-1 rounded-lg border border-slate-300 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 outline-none focus:border-cyan-500 dark:border-slate-700"
      />
    </div>
  );
}

export function SimulationDebuggerView() {
  const { activeWorkspace } = useStudioStore();
  if (!activeWorkspace) return <NoProjectEmptyState title="Simulation Debugger" />;

  return (
    <div className="space-y-4">
      <h1 className="flex items-center gap-2 text-lg font-bold">
        <Terminal className="h-5 w-5 text-cyan-500" />
        Simulation Debugger
      </h1>
      <div className="rounded-lg border border-slate-300 bg-white p-5 text-xs space-y-2 dark:border-slate-800 dark:bg-slate-900">
        <p>
          <strong>Preferred Engine:</strong>{' '}
          <span className="font-mono">{activeWorkspace.project.simulation.preferredEngine}</span>
        </p>
        <p>
          <strong>Target MCU:</strong>{' '}
          <span className="font-mono">{activeWorkspace.project.board.mcu}</span> @{' '}
          {(activeWorkspace.project.board.clockHz / 1_000_000).toFixed(0)} MHz
        </p>
        <p className="text-slate-500">
          Out-of-process <code className="font-mono">avr8js</code> ATmega328P firmware execution, live GPIO pin table, and UART Serial Monitor activate in Phase 5.
        </p>
      </div>
    </div>
  );
}
