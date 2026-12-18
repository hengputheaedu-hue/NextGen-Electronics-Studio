import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FolderOpen, FolderPlus } from 'lucide-react';
import { SUPPORTED_BOARD_PRESETS, type BoardPreset } from '@nextgen/component-schema';
import { CapabilityBadge } from '../../components/CapabilityBadge';
import { useStudioStore } from '../../stores/useStudioStore';
import { studioApi } from '../../services/studioApi';

export function NewProjectWizard() {
  const navigate = useNavigate();
  const { defaultProjectsDir, isNativeRuntime, isBusy, createNewProject } = useStudioStore();

  const [name, setName] = useState('Arduino Uno Blink Lab');
  const [description, setDescription] = useState(
    'Arduino Uno GPIO pin 13 LED blink with UART serial output.'
  );
  const [parentDir, setParentDir] = useState(defaultProjectsDir);
  const [tagsRaw, setTagsRaw] = useState('arduino, uno, gpio');
  const [selectedBoard, setSelectedBoard] = useState<BoardPreset>(SUPPORTED_BOARD_PRESETS[0]);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleBrowse = async () => {
    const picked = await studioApi.pickDirectory('Select Parent Directory', parentDir || defaultProjectsDir);
    if (picked) setParentDir(picked);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const targetDir = (parentDir || defaultProjectsDir).trim();
    if (!name.trim()) {
      setLocalError('Project name is required.');
      return;
    }
    if (!targetDir) {
      setLocalError('Parent workspace directory is required.');
      return;
    }

    try {
      await createNewProject({
        name: name.trim(),
        description: description.trim(),
        parentDir: targetDir,
        board: {
          componentId: selectedBoard.componentId,
          fqbn: selectedBoard.fqbn,
          architecture: selectedBoard.architecture,
          mcu: selectedBoard.mcu,
          clockHz: selectedBoard.clockHz,
          logicVoltage: selectedBoard.logicVoltage,
        },
        preferredEngine: selectedBoard.preferredEngine,
        firmwareExecutionSupported: selectedBoard.capabilityStatus === 'SIMULATABLE',
        tags: tagsRaw
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      navigate('/lab-3d');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-xl font-bold">New Electronics Project Wizard</h1>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          Creates a portable, self-contained project directory with canonical <code className="font-mono">project.json</code>, <code className="font-mono">circuit.json</code>, and <code className="font-mono">firmware/src/main.cpp</code>.
        </p>
      </div>

      {localError && (
        <div className="rounded border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200">
          {localError}
        </div>
      )}

      <div className="grid gap-4 rounded-lg border border-slate-300 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-xs">
            <span className="font-semibold">Project Name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full rounded border border-slate-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-cyan-500 dark:border-slate-700"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold">Tags (comma-separated)</span>
            <input
              type="text"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              className="w-full rounded border border-slate-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-cyan-500 dark:border-slate-700"
            />
          </label>
        </div>

        <label className="space-y-1 text-xs">
          <span className="font-semibold">Parent Directory</span>
          <div className="flex gap-2">
            <input
              type="text"
              value={parentDir || defaultProjectsDir}
              onChange={(e) => setParentDir(e.target.value)}
              className="flex-1 rounded border border-slate-300 bg-transparent px-3 py-2 font-mono text-xs outline-none focus:border-cyan-500 dark:border-slate-700"
            />
            <button
              type="button"
              disabled={!isNativeRuntime}
              onClick={() => void handleBrowse()}
              className="inline-flex items-center gap-1.5 rounded border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Browse
            </button>
          </div>
        </label>

        <label className="space-y-1 text-xs">
          <span className="font-semibold">Description</span>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded border border-slate-300 bg-transparent px-3 py-2 text-xs outline-none focus:border-cyan-500 dark:border-slate-700"
          />
        </label>
      </div>

      {/* Board Selection with Honest Capability Status */}
      <div className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
          Select Target Microcontroller
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          {SUPPORTED_BOARD_PRESETS.map((board) => {
            const active = selectedBoard.componentId === board.componentId;
            return (
              <button
                key={board.componentId}
                type="button"
                onClick={() => setSelectedBoard(board)}
                className={`rounded-lg border p-3.5 text-left transition-colors ${
                  active
                    ? 'border-cyan-500 bg-cyan-500/10'
                    : 'border-slate-300 bg-white hover:border-slate-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-sm font-semibold">{board.name}</div>
                  <CapabilityBadge status={board.capabilityStatus} />
                </div>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                  {board.summary}
                </p>
                <div className="mt-2 flex flex-wrap gap-2 font-mono text-[10px] text-slate-500">
                  <span>FQBN: {board.fqbn}</span>
                  <span>•</span>
                  <span>{board.logicVoltage}V</span>
                  <span>•</span>
                  <span>Engine: {board.preferredEngine}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="rounded border border-slate-300 px-4 py-2 text-xs font-medium dark:border-slate-700"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isBusy || !isNativeRuntime}
          title={!isNativeRuntime ? 'Launch via Tauri desktop runtime to create projects on disk' : ''}
          className="inline-flex items-center gap-2 rounded bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-40"
        >
          <FolderPlus className="h-4 w-4" />
          Create Project
        </button>
      </div>
    </form>
  );
}
