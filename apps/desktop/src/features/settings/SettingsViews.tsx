import { Check, Save } from 'lucide-react';
import { useStudioStore } from '../../stores/useStudioStore';
import type { ThemeMode } from '../../types/studio';

const THEME_OPTIONS: Array<{
  id: ThemeMode;
  name: string;
  subtitle: string;
  bg: string;
  surface: string;
  accent: string;
  accent2: string;
}> = [
  {
    id: 'dark',
    name: 'Lab Dark',
    subtitle: 'Carbon slate & cyan hardware accents',
    bg: '#090d16',
    surface: '#151e30',
    accent: '#06b6d4',
    accent2: '#10b981',
  },
  {
    id: 'blueprint',
    name: 'Blueprint Midnight',
    subtitle: 'Deep EDA navy & schematic sky blue',
    bg: '#050f1f',
    surface: '#0d2240',
    accent: '#38bdf8',
    accent2: '#f59e0b',
  },
  {
    id: 'light',
    name: 'Studio Light',
    subtitle: 'Crisp daylight workbench & teal',
    bg: '#f1f5f9',
    surface: '#ffffff',
    accent: '#0891b2',
    accent2: '#059669',
  },
];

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

      <div className="studio-surface space-y-5 rounded-xl border p-5 text-xs">
        <div className="space-y-2.5">
          <div>
            <div className="font-semibold">Interface Theme</div>
            <div className="text-slate-500">
              Synchronizes the IDE shell, 3D laboratory workbench, and 2D schematic canvas.
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {THEME_OPTIONS.map((opt) => {
              const active = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void setTheme(opt.id)}
                  className={`flex flex-col rounded-lg border p-3 text-left transition-all ${
                    active
                      ? 'border-cyan-500 ring-2 ring-cyan-500/25'
                      : 'border-slate-300 hover:border-cyan-500/50 dark:border-slate-700'
                  }`}
                >
                  {/* Mini IDE Swatch Preview */}
                  <div
                    className="mb-2.5 flex h-12 w-full overflow-hidden rounded border border-black/15"
                    style={{ backgroundColor: opt.bg }}
                  >
                    <div
                      className="w-4 border-r border-white/10"
                      style={{ backgroundColor: opt.surface }}
                    />
                    <div className="flex flex-1 flex-col justify-between p-1.5">
                      <div className="flex items-center gap-1">
                        <span
                          className="h-1.5 w-6 rounded-full"
                          style={{ backgroundColor: opt.accent }}
                        />
                        <span
                          className="h-1.5 w-3 rounded-full"
                          style={{ backgroundColor: opt.accent2 }}
                        />
                      </div>
                      <div
                        className="h-4 w-full rounded-xs opacity-80"
                        style={{ backgroundColor: opt.surface }}
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold">{opt.name}</span>
                    {active && (
                      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-cyan-600 text-white">
                        <Check className="h-2.5 w-2.5" />
                      </span>
                    )}
                  </div>
                  <span className="mt-0.5 text-[11px] text-slate-500">{opt.subtitle}</span>
                </button>
              );
            })}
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
