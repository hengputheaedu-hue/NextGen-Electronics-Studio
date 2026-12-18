import { Save } from 'lucide-react';
import { useStudioStore } from '../../stores/useStudioStore';

export function ProjectSettingsView() {
  const { activeWorkspace, isDirty, updateProjectMetadata, saveActiveProject } = useStudioStore();

  if (!activeWorkspace) {
    return (
      <div className="text-xs text-slate-500">
        Open a project first to inspect or edit project settings.
      </div>
    );
  }

  const { project } = activeWorkspace;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold">Project Settings</h1>
          <p className="text-xs text-slate-500">
            Persists atomically to <code className="font-mono">project.json</code> and SQLite index.
          </p>
        </div>
        <button
          type="button"
          disabled={!isDirty}
          onClick={() => void saveActiveProject()}
          className="inline-flex items-center gap-1.5 rounded bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-40"
        >
          <Save className="h-3.5 w-3.5" />
          Save Changes
        </button>
      </div>

      <div className="space-y-4 rounded-lg border border-slate-300 bg-white p-5 text-xs dark:border-slate-800 dark:bg-slate-900">
        <label className="block space-y-1">
          <span className="font-semibold">Project Name</span>
          <input
            type="text"
            value={project.name}
            onChange={(e) => updateProjectMetadata({ name: e.target.value })}
            className="w-full rounded border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
          />
        </label>

        <label className="block space-y-1">
          <span className="font-semibold">Description</span>
          <textarea
            rows={3}
            value={project.description}
            onChange={(e) => updateProjectMetadata({ description: e.target.value })}
            className="w-full rounded border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
          />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="font-semibold">Serial Baud Rate</span>
            <select
              value={project.simulation.serialBaudRate}
              onChange={(e) =>
                updateProjectMetadata({
                  simulation: {
                    ...project.simulation,
                    serialBaudRate: Number(e.target.value),
                  },
                })
              }
              className="w-full rounded border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            >
              {[9600, 19200, 38400, 57600, 115200].map((baud) => (
                <option key={baud} value={baud}>
                  {baud} bps
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="font-semibold">Default Simulation Mode</span>
            <select
              value={project.simulation.defaultMode}
              onChange={(e) =>
                updateProjectMetadata({
                  simulation: {
                    ...project.simulation,
                    defaultMode: e.target.value === 'firmware' ? 'firmware' : 'visual',
                  },
                })
              }
              className="w-full rounded border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="firmware">Firmware Simulation (Real Execution)</option>
              <option value="visual">Visual Simulation (Demo Only)</option>
            </select>
          </label>
        </div>
      </div>
    </div>
  );
}

export function AppSettingsView() {
  const {
    theme,
    gridSnapMm,
    defaultProjectsDir,
    setTheme,
    setGridSnapMm,
    setDefaultProjectsDir,
  } = useStudioStore();

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-lg font-bold">Application Settings</h1>
        <p className="text-xs text-slate-500">
          Stored locally in SQLite (<code className="font-mono">user_settings</code>).
        </p>
      </div>

      <div className="space-y-4 rounded-lg border border-slate-300 bg-white p-5 text-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <div>
            <div className="font-semibold">Interface Theme</div>
            <div className="text-slate-500">Switch between engineering dark and light themes.</div>
          </div>
          <div className="flex gap-1.5">
            {(['dark', 'light'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => void setTheme(mode)}
                className={`rounded px-3 py-1.5 font-medium capitalize ${
                  theme === mode
                    ? 'bg-cyan-600 text-white'
                    : 'border border-slate-300 dark:border-slate-700'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 pt-4 dark:border-slate-800">
          <div>
            <div className="font-semibold">Default 3D Grid Snap (mm)</div>
            <div className="text-slate-500">Standard breadboard pitch is 2.54 mm (0.1 inch).</div>
          </div>
          <select
            value={gridSnapMm}
            onChange={(e) => void setGridSnapMm(Number(e.target.value))}
            className="rounded border border-slate-300 bg-white px-3 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-950"
          >
            <option value={1.27}>1.27 mm</option>
            <option value={2.54}>2.54 mm (Default)</option>
            <option value={5.0}>5.00 mm</option>
          </select>
        </div>

        <label className="block space-y-1 border-t border-slate-200 pt-4 dark:border-slate-800">
          <span className="font-semibold">Default Projects Directory</span>
          <input
            type="text"
            value={defaultProjectsDir}
            onChange={(e) => void setDefaultProjectsDir(e.target.value)}
            className="w-full rounded border border-slate-300 bg-transparent px-3 py-2 font-mono text-xs dark:border-slate-700"
          />
        </label>
      </div>
    </div>
  );
}
