import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Box,
  Cpu,
  FileCode2,
  FolderOpen,
  FolderPlus,
  GitFork,
  HelpCircle,
  Home,
  Layers,
  Moon,
  Palette,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Pause,
  Play,
  RotateCcw,
  Save,
  Search,
  Settings,
  Sliders,
  Sparkles,
  Square,
  Sun,
  Terminal,
  Undo2,
  Redo2,
  Wrench,
  AlertCircle,
  CheckCircle2,
  Download,
  RefreshCw,
  X,
} from 'lucide-react';
import { useStudioStore } from '../stores/useStudioStore';
import { studioApi } from '../services/studioApi';
import { ComponentInspector } from '../components/ComponentInspector';
import { CommandPalette } from '../components/CommandPalette';
import { ToastStack } from '../components/ToastStack';
import type { ThemeMode } from '../types/studio';

const THEME_CYCLE: ThemeMode[] = ['dark', 'blueprint', 'light'];
const THEME_META: Record<ThemeMode, { label: string; short: string }> = {
  dark: { label: 'Lab Dark', short: 'Dark' },
  blueprint: { label: 'Blueprint Midnight', short: 'Blueprint' },
  light: { label: 'Studio Light', short: 'Light' },
};

const PRIMARY_NAV = [
  { to: '/', label: 'Dashboard', icon: Home },
  { to: '/new-project', label: 'New Project', icon: FolderPlus },
  { to: '/lab-3d', label: '3D Laboratory', icon: Box },
  { to: '/circuit-2d', label: '2D Circuit', icon: GitFork },
  { to: '/firmware', label: 'Firmware IDE', icon: FileCode2 },
  { to: '/simulation', label: 'Sim Debugger', icon: Terminal },
  { to: '/components', label: 'Component Library', icon: Layers },
  { to: '/ai-assistant', label: 'AI Assistant', icon: Sparkles },
];

const SECONDARY_NAV = [
  { to: '/project-settings', label: 'Project Settings', icon: Sliders },
  { to: '/hardware-manager', label: 'Hardware & Toolchains', icon: Wrench },
  { to: '/app-settings', label: 'App Settings', icon: Settings },
  { to: '/about', label: 'About & Docs', icon: HelpCircle },
];

export function LayoutShell() {
  const navigate = useNavigate();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const {
    appInfo,
    isNativeRuntime,
    theme,
    activeWorkspace,
    isDirty,
    isBusy,
    errorBanner,
    statusMessage,
    bottomTab,
    bottomPanelOpen,
    leftSidebarCollapsed,
    rightSidebarOpen,
    logs,
    validationIssues,
    undoStack,
    redoStack,
    isCompiling,
    compileSucceeded,
    buildOutput,
    simMode,
    simState,
    serialOutput,
    updateStatus,
    availableUpdate,
    updateProgress,
    updateMessage,
    saveActiveProject,
    openProjectAtPath,
    undoCircuit,
    redoCircuit,
    startActiveSimulation,
    pauseSimulation,
    resumeSimulation,
    stopSimulation,
    resetSimulation,
    setTheme,
    setBottomTab,
    toggleBottomPanel,
    toggleLeftSidebar,
    toggleRightSidebar,
    clearError,
    checkForUpdates,
    installAvailableUpdate,
    dismissUpdateBanner,
  } = useStudioStore();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'k' || e.key.toLowerCase() === 'p')) {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (activeWorkspace) {
          void saveActiveProject();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        navigate('/new-project');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (undoStack.length > 0) {
          e.preventDefault();
          undoCircuit();
        }
      } else if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z')
      ) {
        if (redoStack.length > 0) {
          e.preventDefault();
          redoCircuit();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeWorkspace, navigate, saveActiveProject, undoStack.length, redoStack.length, undoCircuit, redoCircuit]);

  const cycleTheme = () => {
    const idx = THEME_CYCLE.indexOf(theme);
    const next = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
    void setTheme(next);
  };

  const ThemeIcon = theme === 'light' ? Sun : theme === 'blueprint' ? Palette : Moon;

  const handleOpenFolder = async () => {
    const picked = await studioApi.pickDirectory('Open Portable Project Directory');
    if (picked) {
      await openProjectAtPath(picked);
      navigate('/lab-3d');
    }
  };

  return (
    <div className="studio-bg flex h-screen w-screen flex-col text-slate-900 dark:text-slate-100">
      {/* Top Engineering Toolbar */}
      <header className="studio-surface flex h-11 shrink-0 items-center justify-between gap-2 border-b px-3">
        <div className="flex items-center gap-1.5 min-w-0">
          <ToolbarButton
            icon={PanelLeft}
            title={leftSidebarCollapsed ? 'Expand Navigation Sidebar' : 'Collapse Navigation Sidebar'}
            onClick={toggleLeftSidebar}
            highlight={!leftSidebarCollapsed}
          />
          <div className="flex items-center gap-2 pr-3 border-r border-slate-300 dark:border-slate-700/70">
            <div className="flex h-6 w-6 items-center justify-center rounded-md bg-gradient-to-br from-cyan-500 to-blue-600 text-white shadow-xs">
              <Cpu className="h-3.5 w-3.5" />
            </div>
            <span className="hidden sm:inline text-xs font-bold tracking-wider uppercase text-slate-800 dark:text-slate-100">
              NEXTGEN Studio
            </span>
          </div>

          <ToolbarButton
            icon={FolderPlus}
            label="New"
            title="New Project (Ctrl+N)"
            onClick={() => navigate('/new-project')}
          />
          <ToolbarButton
            icon={FolderOpen}
            label="Open"
            title="Open Portable Project Directory"
            onClick={handleOpenFolder}
            disabled={!isNativeRuntime}
          />
          <ToolbarButton
            icon={Save}
            label={isDirty ? 'Save*' : 'Save'}
            title="Save Project (Ctrl+S)"
            onClick={() => void saveActiveProject()}
            disabled={!activeWorkspace || isBusy}
            highlight={isDirty}
          />

          <div className="mx-0.5 h-4 w-px bg-slate-300 dark:bg-slate-700" />

          <ToolbarButton
            icon={Undo2}
            title="Undo Circuit Action (Ctrl+Z)"
            onClick={undoCircuit}
            disabled={undoStack.length === 0}
          />
          <ToolbarButton
            icon={Redo2}
            title="Redo Circuit Action (Ctrl+Y)"
            onClick={redoCircuit}
            disabled={redoStack.length === 0}
          />

          <div className="mx-0.5 h-4 w-px bg-slate-300 dark:bg-slate-700" />

          {/* Simulation Transport Cluster */}
          <div className="flex items-center gap-0.5 rounded-md border border-slate-300/80 bg-slate-100/70 p-0.5 dark:border-slate-700/80 dark:bg-slate-950/50">
            <button
              type="button"
              title={
                simState === 'paused'
                  ? 'Resume Firmware Simulation'
                  : 'Validate, Compile & Run Firmware Simulation'
              }
              onClick={() =>
                void (simState === 'paused' ? resumeSimulation() : startActiveSimulation())
              }
              disabled={!activeWorkspace || isCompiling || simState === 'running'}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                simState === 'running'
                  ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                  : 'bg-emerald-600 text-white hover:bg-emerald-500'
              }`}
            >
              {simState === 'running' ? (
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              ) : (
                <Play className="h-3 w-3" />
              )}
              <span>{simState === 'paused' ? 'Resume' : simState === 'running' ? 'Running' : 'Run'}</span>
            </button>
            <button
              type="button"
              title="Pause Simulation"
              onClick={() => void pauseSimulation()}
              disabled={simState !== 'running'}
              className="rounded p-1 text-amber-600 transition-colors hover:bg-amber-500/15 disabled:opacity-35 dark:text-amber-400"
            >
              <Pause className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Stop Simulation"
              onClick={() => void stopSimulation()}
              disabled={simState !== 'running' && simState !== 'paused'}
              className="rounded p-1 text-rose-600 transition-colors hover:bg-rose-500/15 disabled:opacity-35 dark:text-rose-400"
            >
              <Square className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Reset MCU"
              onClick={() => void resetSimulation()}
              disabled={simState !== 'running' && simState !== 'paused'}
              className="rounded p-1 text-cyan-600 transition-colors hover:bg-cyan-500/15 disabled:opacity-35 dark:text-cyan-400"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Center Command Palette Trigger */}
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          title="Open Command Palette (Ctrl+K)"
          className="hidden lg:flex items-center gap-2 rounded-md border border-slate-300/90 bg-slate-100/70 px-3 py-1 text-[11px] text-slate-500 transition-colors hover:border-cyan-500/60 hover:text-slate-700 dark:border-slate-700/80 dark:bg-slate-950/50 dark:text-slate-400 dark:hover:text-slate-200"
        >
          <Search className="h-3 w-3 text-cyan-500" />
          <span>Search commands, views, themes...</span>
          <kbd className="ml-3 rounded border border-slate-300 px-1 py-0.2 font-mono text-[10px] dark:border-slate-700">
            Ctrl+K
          </kbd>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {activeWorkspace && (
            <span
              className={`hidden xl:inline-flex rounded border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${
                simMode === 'firmware'
                  ? 'border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300'
                  : 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
              title="Current Simulation Mode"
            >
              {simMode === 'firmware' ? 'FIRMWARE SIM' : 'VISUAL ONLY'}
            </span>
          )}
          <ToolbarButton
            icon={Search}
            title="Open Command Palette (Ctrl+K)"
            onClick={() => setPaletteOpen(true)}
            className="lg:hidden"
          />
          {updateStatus === 'available' && availableUpdate ? (
            <button
              type="button"
              onClick={() => void installAvailableUpdate()}
              className="inline-flex items-center gap-1.5 rounded bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors"
              title={`Download, verify signature, and update to v${availableUpdate.version}`}
            >
              <Download className="h-3.5 w-3.5" />
              Update v{availableUpdate.version}
            </button>
          ) : (
            <ToolbarButton
              icon={RefreshCw}
              label={
                updateStatus === 'checking'
                  ? 'Checking...'
                  : updateStatus === 'downloading'
                    ? `Updating${updateProgress?.percent !== null && updateProgress?.percent !== undefined ? ` ${updateProgress.percent}%` : '...'}`
                    : 'Update'
              }
              title="Check for signed application updates"
              onClick={() => void checkForUpdates()}
              disabled={updateStatus === 'checking' || updateStatus === 'downloading'}
            />
          )}
          <ToolbarButton
            icon={PanelBottom}
            title="Toggle Bottom Panel"
            onClick={toggleBottomPanel}
            highlight={bottomPanelOpen}
          />
          <ToolbarButton
            icon={PanelRight}
            title="Toggle Right Inspector"
            onClick={toggleRightSidebar}
            highlight={rightSidebarOpen}
          />
          <ToolbarButton
            icon={ThemeIcon}
            label={THEME_META[theme].short}
            title={`Theme: ${THEME_META[theme].label} — click to cycle (Lab Dark / Blueprint Midnight / Studio Light)`}
            onClick={cycleTheme}
          />
        </div>
      </header>

      {/* Error Notification Banner */}
      {errorBanner && (
        <div className="flex items-center justify-between border-b border-rose-500/40 bg-rose-500/15 px-4 py-1.5 text-xs text-rose-700 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={clearError}
            className="rounded p-0.5 hover:bg-rose-500/20"
            aria-label="Dismiss error"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Live Update Status & Progress Banner (All States) */}
      {updateStatus !== 'idle' && (
        <div
          role="status"
          aria-live="polite"
          className={`flex items-center justify-between border-b px-4 py-1.5 text-xs ${
            updateStatus === 'error'
              ? 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-200'
              : updateStatus === 'checking'
                ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-800 dark:text-cyan-200'
                : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {updateStatus === 'checking' && (
              <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" />
            )}
            {updateStatus === 'up-to-date' && (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            )}
            {(updateStatus === 'available' || updateStatus === 'downloading') && (
              <Download className="h-3.5 w-3.5 shrink-0" />
            )}
            {updateStatus === 'error' && (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="truncate">{updateMessage}</span>
            {updateStatus === 'downloading' &&
              updateProgress?.percent !== null &&
              updateProgress?.percent !== undefined && (
                <div className="h-1.5 w-36 shrink-0 overflow-hidden rounded-full bg-emerald-950/30">
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${updateProgress.percent}%` }}
                  />
                </div>
              )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {updateStatus === 'available' && (
              <button
                type="button"
                onClick={() => void installAvailableUpdate()}
                className="rounded bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
              >
                Install Update &amp; Restart
              </button>
            )}
            {updateStatus === 'error' && (
              <button
                type="button"
                onClick={() => void checkForUpdates()}
                className="rounded border border-amber-500/50 px-2.5 py-0.5 text-[11px] font-medium hover:bg-amber-500/20"
              >
                Retry
              </button>
            )}
            {updateStatus !== 'downloading' && (
              <button
                type="button"
                onClick={dismissUpdateBanner}
                className="rounded p-0.5 hover:bg-black/10 dark:hover:bg-white/10"
                aria-label="Dismiss update status"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Workbench Area */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Navigation & Project Explorer Sidebar (Collapsible Activity Rail) */}
        <aside
          className={`studio-surface-2 flex shrink-0 flex-col border-r transition-all duration-150 ${
            leftSidebarCollapsed ? 'w-13' : 'w-56'
          }`}
        >
          <div className="flex-1 overflow-y-auto p-2 space-y-4">
            <nav aria-label="Primary Workspace" className="space-y-0.5">
              {!leftSidebarCollapsed && (
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Workspace
                </div>
              )}
              {PRIMARY_NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  title={item.label}
                  className={({ isActive }) =>
                    `flex items-center rounded-md text-xs font-medium transition-colors ${
                      leftSidebarCollapsed ? 'justify-center p-2' : 'gap-2 px-2 py-1.5'
                    } ${
                      isActive
                        ? 'bg-cyan-600/15 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300 shadow-2xs'
                        : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-white/5'
                    }`
                  }
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  {!leftSidebarCollapsed && <span className="truncate">{item.label}</span>}
                </NavLink>
              ))}
            </nav>

            {/* Portable Project Explorer */}
            {!leftSidebarCollapsed && (
              <div className="border-t border-slate-300 pt-3 dark:border-slate-700/60">
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Project Explorer
                </div>
                {activeWorkspace ? (
                  <div className="space-y-1 px-2 text-xs font-mono text-slate-600 dark:text-slate-300">
                    <div className="truncate font-sans font-semibold text-slate-900 dark:text-slate-100">
                      {activeWorkspace.project.name}
                    </div>
                    <div className="pl-2 text-[11px] opacity-80">├── project.json</div>
                    <div className="pl-2 text-[11px] opacity-80">├── circuit.json</div>
                    <div className="pl-2 text-[11px] opacity-80">├── firmware/src/main.cpp</div>
                    <div className="pl-2 text-[11px] opacity-80">└── simulation/configuration.json</div>
                  </div>
                ) : (
                  <p className="px-2 text-[11px] text-slate-500">
                    No active project loaded. Create or open one from Dashboard.
                  </p>
                )}
              </div>
            )}

            <nav
              aria-label="System"
              className="border-t border-slate-300 pt-3 dark:border-slate-700/60 space-y-0.5"
            >
              {!leftSidebarCollapsed && (
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  System
                </div>
              )}
              {SECONDARY_NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  title={item.label}
                  className={({ isActive }) =>
                    `flex items-center rounded-md text-xs font-medium transition-colors ${
                      leftSidebarCollapsed ? 'justify-center p-2' : 'gap-2 px-2 py-1.5'
                    } ${
                      isActive
                        ? 'bg-cyan-600/15 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300'
                        : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-white/5'
                    }`
                  }
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  {!leftSidebarCollapsed && <span className="truncate">{item.label}</span>}
                </NavLink>
              ))}
            </nav>
          </div>
        </aside>

        {/* Center Viewport + Bottom Panel */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <main className="min-h-0 flex-1 overflow-y-auto p-5">
            <Outlet />
          </main>

          {bottomPanelOpen && (
            <section
              aria-label="Console and Diagnostics"
              className="studio-surface flex h-44 shrink-0 flex-col border-t"
            >
              <div className="flex items-center gap-1 border-b border-slate-200 px-3 py-1 dark:border-slate-800">
                {(
                  [
                    ['diagnostics', `Diagnostics (${validationIssues.length})`],
                    ['build', 'Build Output'],
                    ['serial', 'Serial Monitor'],
                    ['logs', `System Logs (${logs.length})`],
                  ] as const
                ).map(([tab, label]) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setBottomTab(tab)}
                    className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      bottomTab === tab
                        ? 'bg-cyan-600/15 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex-1 overflow-y-auto p-3 font-mono text-xs">
                {bottomTab === 'diagnostics' && (
                  validationIssues.length === 0 ? (
                    <div className="text-emerald-600 dark:text-emerald-400">
                      0 structural circuit validation issues detected.
                    </div>
                  ) : (
                    <ul className="space-y-1">
                      {validationIssues.map((issue, i) => (
                        <li
                          key={`${issue.code}-${i}`}
                          className={
                            issue.severity === 'error'
                              ? 'text-rose-600 dark:text-rose-400'
                              : issue.severity === 'warning'
                                ? 'text-amber-600 dark:text-amber-300'
                                : 'text-cyan-700 dark:text-cyan-300'
                          }
                        >
                          [{issue.severity.toUpperCase()}] {issue.code}: {issue.message}
                        </li>
                      ))}
                    </ul>
                  )
                )}
                {bottomTab === 'build' && (
                  <pre className="whitespace-pre-wrap text-slate-700 dark:text-slate-200">
                    {buildOutput ||
                      'Click Compile in Firmware IDE or Run in the toolbar to compile with external arduino-cli.'}
                  </pre>
                )}
                {bottomTab === 'serial' && (
                  <pre className="whitespace-pre-wrap text-emerald-700 dark:text-emerald-300">
                    {serialOutput ||
                      `UART Serial Monitor (${activeWorkspace?.project.simulation.serialBaudRate ?? 9600} baud) — waiting for MCU TX output.`}
                  </pre>
                )}
                {bottomTab === 'logs' && (
                  <div className="space-y-1">
                    {logs.map((entry) => (
                      <div key={entry.id} className="flex gap-2">
                        <span className="text-slate-500">[{entry.timestamp}]</span>
                        <span className="font-semibold text-cyan-600 dark:text-cyan-400">
                          {entry.source}:
                        </span>
                        <span
                          className={
                            entry.level === 'error'
                              ? 'text-rose-600 dark:text-rose-400'
                              : entry.level === 'warning'
                                ? 'text-amber-600 dark:text-amber-300'
                                : 'text-slate-700 dark:text-slate-200'
                          }
                        >
                          {entry.message}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Right Inspector Sidebar */}
        {rightSidebarOpen && (
          <aside className="studio-surface-2 flex w-64 shrink-0 flex-col border-l p-3 text-xs overflow-y-auto">
            <div className="mb-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Inspector
            </div>
            <ComponentInspector />
          </aside>
        )}
      </div>

      {/* Bottom Engineering Status Bar */}
      <footer className="studio-surface flex h-6 shrink-0 items-center justify-between border-t px-3 text-[11px] text-slate-600 dark:text-slate-400">
        <div className="flex items-center gap-4">
          <span className="font-medium text-cyan-700 dark:text-cyan-400">
            {activeWorkspace ? activeWorkspace.project.board.fqbn : 'No Board Selected'}
          </span>
          <span>
            Build:{' '}
            {isCompiling
              ? 'Compiling...'
              : compileSucceeded === true
                ? 'OK'
                : compileSucceeded === false
                  ? 'Failed'
                  : 'Idle'}
          </span>
          <span className={simState === 'running' ? 'font-semibold text-emerald-500' : ''}>
            Sim: {simState}
          </span>
          <span className="hidden md:inline truncate max-w-md">{statusMessage}</span>
        </div>
        <div className="flex items-center gap-3 font-mono">
          <span>{THEME_META[theme].label}</span>
          <span>{isNativeRuntime ? 'Tauri Desktop' : 'Web Preview'}</span>
          <span>v{appInfo?.version ?? '1.1.0'}</span>
          <span className="text-emerald-600 dark:text-emerald-400">OFFLINE-READY</span>
        </div>
      </footer>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <ToastStack />
    </div>
  );
}

function ToolbarButton({
  icon: Icon,
  label,
  title,
  onClick,
  disabled,
  highlight,
  className = '',
}: {
  icon: React.ComponentType<{ className?: string }>;
  label?: string;
  title: string;
  onClick?: () => void;
  disabled?: boolean;
  highlight?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        highlight
          ? 'bg-cyan-600/15 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300'
          : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-white/10'
      } ${className}`}
    >
      <Icon className="h-3.5 w-3.5" />
      {label && <span>{label}</span>}
    </button>
  );
}
