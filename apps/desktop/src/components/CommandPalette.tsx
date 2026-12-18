import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Cpu,
  FileCode2,
  FolderPlus,
  GitFork,
  Home,
  Layers,
  Palette,
  Play,
  RefreshCw,
  Save,
  Search,
  Settings,
  Sparkles,
  Square,
  Terminal,
  Wrench,
} from 'lucide-react';
import { useStudioStore } from '../stores/useStudioStore';

interface CommandAction {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const {
    activeWorkspace,
    simState,
    saveActiveProject,
    compileActiveFirmware,
    startActiveSimulation,
    stopSimulation,
    loadSandboxWorkspace,
    setTheme,
    checkForUpdates,
  } = useStudioStore();

  const actions = useMemo<CommandAction[]>(() => {
    const items: CommandAction[] = [
      {
        id: 'nav-dashboard',
        label: 'Go to Dashboard',
        category: 'Navigation',
        icon: Home,
        run: () => navigate('/'),
      },
      {
        id: 'nav-new',
        label: 'New Electronics Project',
        category: 'Project',
        shortcut: 'Ctrl+N',
        icon: FolderPlus,
        run: () => navigate('/new-project'),
      },
      {
        id: 'sandbox-uno',
        label: 'Launch 3D Arduino Uno Blink Sandbox (Split Code + 3D)',
        category: 'Workbench',
        icon: Cpu,
        run: () => {
          loadSandboxWorkspace();
          navigate('/lab-3d');
        },
      },
      {
        id: 'nav-lab3d',
        label: 'Open Split Studio (Code + 3D Laboratory)',
        category: 'Workbench',
        icon: Box,
        run: () => navigate('/lab-3d'),
      },
      {
        id: 'nav-circuit2d',
        label: 'Open 2D Circuit Designer',
        category: 'Workbench',
        icon: GitFork,
        run: () => navigate('/circuit-2d'),
      },
      {
        id: 'nav-firmware',
        label: 'Open Firmware IDE (Monaco Offline)',
        category: 'Workbench',
        icon: FileCode2,
        run: () => navigate('/firmware'),
      },
      {
        id: 'nav-sim',
        label: 'Open Simulation Debugger (GPIO + Serial)',
        category: 'Workbench',
        icon: Terminal,
        run: () => navigate('/simulation'),
      },
      {
        id: 'nav-components',
        label: 'Open Component Library Manager',
        category: 'Catalog',
        icon: Layers,
        run: () => navigate('/components'),
      },
      {
        id: 'nav-ai',
        label: 'Open Optional Gemini AI Assistant',
        category: 'Assistant',
        icon: Sparkles,
        run: () => navigate('/ai-assistant'),
      },
      {
        id: 'nav-hardware',
        label: 'Open Hardware & Toolchain Manager',
        category: 'System',
        icon: Wrench,
        run: () => navigate('/hardware-manager'),
      },
      {
        id: 'nav-settings',
        label: 'Open Application Settings',
        category: 'System',
        icon: Settings,
        run: () => navigate('/app-settings'),
      },
      {
        id: 'theme-dark',
        label: 'Theme: Lab Dark (Carbon & Cyan)',
        category: 'Appearance',
        icon: Palette,
        run: () => void setTheme('dark'),
      },
      {
        id: 'theme-blueprint',
        label: 'Theme: Blueprint Midnight (EDA Navy)',
        category: 'Appearance',
        icon: Palette,
        run: () => void setTheme('blueprint'),
      },
      {
        id: 'theme-light',
        label: 'Theme: Studio Light (Daylight)',
        category: 'Appearance',
        icon: Palette,
        run: () => void setTheme('light'),
      },
      {
        id: 'check-updates',
        label: 'Check for Signed Application Updates',
        category: 'System',
        icon: RefreshCw,
        run: () => void checkForUpdates(),
      },
    ];

    if (activeWorkspace) {
      items.unshift(
        {
          id: 'action-save',
          label: `Save "${activeWorkspace.project.name}"`,
          category: 'Project',
          shortcut: 'Ctrl+S',
          icon: Save,
          run: () => void saveActiveProject(),
        },
        {
          id: 'action-compile',
          label: 'Compile Firmware (arduino-cli)',
          category: 'Simulation',
          icon: FileCode2,
          run: () => void compileActiveFirmware(),
        },
        simState === 'running'
          ? {
              id: 'action-stop',
              label: 'Stop Firmware Simulation',
              category: 'Simulation',
              icon: Square,
              run: () => void stopSimulation(),
            }
          : {
              id: 'action-run',
              label: 'Compile & Run Firmware Simulation (avr8js)',
              category: 'Simulation',
              icon: Play,
              run: () => void startActiveSimulation(),
            }
      );
    }

    return items;
  }, [
    activeWorkspace,
    simState,
    navigate,
    saveActiveProject,
    compileActiveFirmware,
    startActiveSimulation,
    stopSimulation,
    loadSandboxWorkspace,
    setTheme,
    checkForUpdates,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) || a.category.toLowerCase().includes(q)
    );
  }, [actions, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const execute = (item: CommandAction | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/65 pt-20 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command Palette"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2.5 border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
          <Search className="h-4 w-4 text-cyan-500 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                execute(filtered[activeIndex]);
              }
            }}
            placeholder="Type a command, view, theme, or simulation action..."
            className="flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100"
          />
          <kbd className="rounded border border-slate-300 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:border-slate-700">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No matching commands found.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => execute(item)}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                    selected
                      ? 'bg-cyan-600/15 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-200'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Icon className="h-3.5 w-3.5 shrink-0 opacity-85" />
                    <span className="truncate font-medium">{item.label}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400">
                      {item.category}
                    </span>
                    {item.shortcut && (
                      <kbd className="rounded border border-slate-300 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:border-slate-700">
                        {item.shortcut}
                      </kbd>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
