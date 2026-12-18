import { Link } from 'react-router-dom';
import { useStudioStore } from '../../stores/useStudioStore';
import { SplitStudioWorkspace } from './SplitStudioWorkspace';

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
  const activeWorkspace = useStudioStore((s) => s.activeWorkspace);
  if (!activeWorkspace) return <NoProjectEmptyState title="3D Electronics Laboratory" />;
  return <SplitStudioWorkspace initialLayout="code-3d" />;
}

export function Circuit2DView() {
  const activeWorkspace = useStudioStore((s) => s.activeWorkspace);
  if (!activeWorkspace) return <NoProjectEmptyState title="2D Circuit Designer" />;
  return <SplitStudioWorkspace initialLayout="code-2d" />;
}

export function FirmwareEditorView() {
  const activeWorkspace = useStudioStore((s) => s.activeWorkspace);
  if (!activeWorkspace) return <NoProjectEmptyState title="Firmware IDE + Live 3D Simulation" />;
  return <SplitStudioWorkspace initialLayout="code-3d" />;
}

export function SimulationDebuggerView() {
  const activeWorkspace = useStudioStore((s) => s.activeWorkspace);
  if (!activeWorkspace) return <NoProjectEmptyState title="Simulation Debugger + Live 3D Lab" />;
  return <SplitStudioWorkspace initialLayout="3d-debugger" />;
}
