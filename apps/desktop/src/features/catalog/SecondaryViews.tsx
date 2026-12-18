import {
  MVP_COMPONENT_CATALOG,
  SUPPORTED_BOARD_PRESETS,
} from '@nextgen/component-schema';
import { CapabilityBadge } from '../../components/CapabilityBadge';
import { useStudioStore } from '../../stores/useStudioStore';
import { HelpCircle, Layers, Sparkles, Wrench } from 'lucide-react';

export function ComponentLibraryView() {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-lg font-bold">
          <Layers className="h-5 w-5 text-cyan-500" />
          Component Library Manager
        </h1>
        <p className="text-xs text-slate-500">
          Every component and board explicitly declares its simulation capability status and metric pinout.
        </p>
      </div>

      <section className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Active 3D MVP Components ({MVP_COMPONENT_CATALOG.length})
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          {MVP_COMPONENT_CATALOG.map((comp) => (
            <div
              key={comp.id}
              className="rounded-lg border border-slate-300 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold">{comp.name}</div>
                  <div className="font-mono text-[11px] text-slate-500">{comp.id}</div>
                </div>
                <CapabilityBadge status={comp.capabilityStatus} />
              </div>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{comp.description}</p>
              <div className="mt-2 text-[11px] font-mono text-slate-500">
                Pins: {comp.pins.length} • Size: {comp.model3d.dimensionsMm.join('×')} mm • Engines: {comp.supportedEngines.join(', ')}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Microcontroller Roadmap ({SUPPORTED_BOARD_PRESETS.length})
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          {SUPPORTED_BOARD_PRESETS.map((b) => (
            <div
              key={b.componentId}
              className="rounded-lg border border-slate-300 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold">{b.name}</div>
                  <div className="font-mono text-[11px] text-slate-500">{b.componentId}</div>
                </div>
                <CapabilityBadge status={b.capabilityStatus} />
              </div>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{b.summary}</p>
              <div className="mt-2 text-[11px] font-mono text-slate-500">
                Availability: {b.phaseAvailability} • Engine: {b.preferredEngine}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export function HardwareManagerView() {
  const { toolchainStatus, refreshToolchainStatus } = useStudioStore();
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="flex items-center gap-2 text-lg font-bold">
          <Wrench className="h-5 w-5 text-cyan-500" />
          Hardware &amp; Toolchain Manager
        </h1>
        <button
          type="button"
          onClick={() => void refreshToolchainStatus()}
          className="rounded border border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          Re-Detect Toolchains
        </button>
      </div>
      <div className="rounded-lg border border-slate-300 bg-white p-5 text-xs space-y-3 dark:border-slate-800 dark:bg-slate-900">
        <p className="text-slate-600 dark:text-slate-300">
          External firmware toolchains and simulation engines are invoked out-of-process with strict path confinement and GPL isolation boundaries.
        </p>
        <div className="space-y-2 font-mono">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 p-3 dark:border-slate-800">
            <div>
              <div className="font-semibold">arduino-cli (External GPLv3 CLI)</div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {toolchainStatus?.binaryPath ?? toolchainStatus?.message ?? 'Checking...'}
              </div>
            </div>
            <div className="text-right">
              <span
                className={
                  toolchainStatus?.found && toolchainStatus.avrCoreInstalled
                    ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                    : 'text-amber-600 dark:text-amber-400 font-semibold'
                }
              >
                {toolchainStatus?.found
                  ? `${toolchainStatus.version ?? 'Detected'} • arduino:avr ${toolchainStatus.avrCoreInstalled ? 'READY' : 'MISSING'}`
                  : 'Not Detected'}
              </span>
            </div>
          </div>
          <div className="flex justify-between rounded border border-slate-200 p-3 dark:border-slate-800">
            <span>avr8js Worker (MIT Isolated Node.js Process — ATmega328P)</span>
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">ACTIVE MVP ENGINE</span>
          </div>
          <div className="flex justify-between rounded border border-slate-200 p-3 dark:border-slate-800">
            <span>Renode (MIT) / Espressif QEMU (GPLv2 External) / ngspice (BSD)</span>
            <span className="text-slate-500">Phase 6 Adapters</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AiAssistantView() {
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <h1 className="flex items-center gap-2 text-lg font-bold">
        <Sparkles className="h-5 w-5 text-cyan-500" />
        Optional AI Assistant (Gemini + MCP)
      </h1>
      <div className="rounded-lg border border-slate-300 bg-white p-5 text-xs space-y-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="font-semibold text-emerald-600 dark:text-emerald-400">
          Offline-First Mode Active — Zero AI Credentials Required
        </div>
        <p className="text-slate-600 dark:text-slate-300">
          Core 3D design, circuit validation, local compilation, and firmware simulation operate completely offline without an AI key.
        </p>
        <p className="text-slate-500">
          Optional Google Gemini (<code className="font-mono">@google/genai</code>) integration with Windows Credential Manager key storage, diff preview, and explicit user confirmation before mutations arrives in Phase 7.
        </p>
      </div>
    </div>
  );
}

export function AboutDocsView() {
  const {
    appInfo,
    updateStatus,
    availableUpdate,
    updateMessage,
    checkForUpdates,
    installAvailableUpdate,
  } = useStudioStore();
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <h1 className="flex items-center gap-2 text-lg font-bold">
        <HelpCircle className="h-5 w-5 text-cyan-500" />
        About NEXTGEN Electronics Studio
      </h1>
      <div className="rounded-lg border border-slate-300 bg-white p-5 text-xs space-y-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-2 sm:grid-cols-2 font-mono">
          <div>Version: v{appInfo?.version ?? '0.1.0'}</div>
          <div>Platform: {appInfo?.platform ?? 'windows'}</div>
          <div>Desktop Shell: Tauri 2 + Rust</div>
          <div>Local DB: SQLite (rusqlite WAL)</div>
        </div>
        <p className="border-t border-slate-200 pt-3 text-slate-600 dark:border-slate-800 dark:text-slate-400">
          All core dependencies use permissive open-source licenses (MIT, Apache-2.0, BSD, ISC). External GPL tools (<code className="font-mono">arduino-cli</code>, <code className="font-mono">qemu</code>) are strictly isolated as separate subprocesses and never linked into application binaries.
        </p>
      </div>

      {/* One-Click Signed Application Updates */}
      <div className="rounded-lg border border-slate-300 bg-white p-5 text-xs space-y-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-semibold">Software Updates (Signed One-Click)</div>
            <p className="mt-0.5 text-slate-500">
              Updates are strictly user-initiated (offline-first), cryptographically verified with Ed25519 signatures, and installed in-place automatically.
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            {updateStatus === 'available' && availableUpdate ? (
              <button
                type="button"
                onClick={() => void installAvailableUpdate()}
                className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                Install v{availableUpdate.version} &amp; Restart
              </button>
            ) : (
              <button
                type="button"
                disabled={updateStatus === 'checking' || updateStatus === 'downloading'}
                onClick={() => void checkForUpdates()}
                className="rounded bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-40"
              >
                {updateStatus === 'checking' ? 'Checking...' : 'Check for Updates'}
              </button>
            )}
          </div>
        </div>
        {updateMessage && (
          <div className="rounded border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] dark:border-slate-800 dark:bg-slate-950">
            {updateMessage}
          </div>
        )}
      </div>
    </div>
  );
}
