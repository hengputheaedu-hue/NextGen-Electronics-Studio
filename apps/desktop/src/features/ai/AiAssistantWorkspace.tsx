import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Columns2,
  Cpu,
  FileCode2,
  FileDiff,
  KeyRound,
  Loader2,
  Lock,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  WifiOff,
  Wrench,
  X,
  Zap,
} from 'lucide-react';

export interface AiKeyStatusUI {
  configured: boolean;
  provider: string;
  model: string;
  storageBackend: string;
}

export interface AiAssistResponseUI {
  explanation: string;
  proposedFirmwareCode?: string | null;
  suggestedActions: string[];
  modelUsed: string;
  requiresUserConfirmation: boolean;
}

export interface AiAssistantWorkspaceProps {
  projectName: string | null;
  boardFqbn: string | null;
  hasActiveProject: boolean;
  currentFirmwareCode: string;
  validationIssueCount: number;
  keyStatus: AiKeyStatusUI | null;
  isNativeRuntime: boolean;
  isLoading: boolean;
  lastResponse: AiAssistResponseUI | null;
  errorMessage: string | null;
  onSaveApiKey: (apiKey: string) => Promise<void>;
  onDeleteApiKey: () => Promise<void>;
  onAskAi: (taskKind: string, prompt: string, model: string, consented: boolean) => Promise<void>;
  onApplyProposedCode: (code: string) => void;
  onDiscardProposal: () => void;
}

interface QuickActionPreset {
  taskKind: string;
  label: string;
  description: string;
  defaultPrompt: string;
}

const GEMINI_MODELS = [
  {
    id: 'gemini-2.5-flash',
    label: 'gemini-2.5-flash (Fast — Recommended)',
  },
  {
    id: 'gemini-2.5-pro',
    label: 'gemini-2.5-pro (Deep Engineering Reasoning)',
  },
] as const;

const QUICK_ACTIONS: readonly QuickActionPreset[] = [
  {
    taskKind: 'explain_circuit',
    label: 'Explain Circuit',
    description: 'Walk through nets, pin assignments, and component roles.',
    defaultPrompt:
      'Explain the active circuit topology, pin connections, power rails, and how the firmware interacts with each connected component.',
  },
  {
    taskKind: 'fix_errors',
    label: 'Fix Validation / Build Errors',
    description: 'Diagnose electrical validation warnings or compiler errors.',
    defaultPrompt:
      'Analyze the active circuit validation issues and firmware code, identify root causes, and propose a minimal, safe fix.',
  },
  {
    taskKind: 'generate_code',
    label: 'Generate Arduino Code',
    description: 'Draft firmware matched to the canonical circuit pinout.',
    defaultPrompt:
      'Generate clean, well-commented Arduino C++ firmware that matches the exact microcontroller pins wired in this project.',
  },
  {
    taskKind: 'suggest_wiring',
    label: 'Suggest Wiring Improvements',
    description: 'Check current-limiting resistors, grounding, and pin choices.',
    defaultPrompt:
      'Review the wiring and component choices for electrical safety (series resistors, pull-ups, ground references, and pin capabilities) and suggest improvements.',
  },
] as const;

const PRESET_PROMPTS = new Set(QUICK_ACTIONS.map((a) => a.defaultPrompt));

type CodePreviewMode = 'side-by-side' | 'unified';

interface UnifiedDiffLine {
  kind: 'context' | 'removed' | 'added';
  beforeLine: number | null;
  afterLine: number | null;
  text: string;
}

function splitLines(text: string): string[] {
  if (text.length === 0) return [];
  return text.replace(/\r\n/g, '\n').split('\n');
}

function computeLineDiff(beforeLines: string[], afterLines: string[]): UnifiedDiffLine[] {
  // Guard against quadratic memory/time on unusually large files
  if (beforeLines.length * afterLines.length > 250_000) {
    const fallback: UnifiedDiffLine[] = [];
    beforeLines.forEach((line, i) => {
      fallback.push({ kind: 'removed', beforeLine: i + 1, afterLine: null, text: line });
    });
    afterLines.forEach((line, i) => {
      fallback.push({ kind: 'added', beforeLine: null, afterLine: i + 1, text: line });
    });
    return fallback;
  }

  const m = beforeLines.length;
  const n = afterLines.length;
  const dp: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (beforeLines[i] === afterLines[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const diff: UnifiedDiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (beforeLines[i] === afterLines[j]) {
      diff.push({
        kind: 'context',
        beforeLine: i + 1,
        afterLine: j + 1,
        text: beforeLines[i],
      });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      diff.push({
        kind: 'removed',
        beforeLine: i + 1,
        afterLine: null,
        text: beforeLines[i],
      });
      i += 1;
    } else {
      diff.push({
        kind: 'added',
        beforeLine: null,
        afterLine: j + 1,
        text: afterLines[j],
      });
      j += 1;
    }
  }

  while (i < m) {
    diff.push({
      kind: 'removed',
      beforeLine: i + 1,
      afterLine: null,
      text: beforeLines[i],
    });
    i += 1;
  }

  while (j < n) {
    diff.push({
      kind: 'added',
      beforeLine: null,
      afterLine: j + 1,
      text: afterLines[j],
    });
    j += 1;
  }

  return diff;
}

export function AiAssistantWorkspace({
  projectName,
  boardFqbn,
  hasActiveProject,
  currentFirmwareCode,
  validationIssueCount,
  keyStatus,
  isNativeRuntime,
  isLoading,
  lastResponse,
  errorMessage,
  onSaveApiKey,
  onDeleteApiKey,
  onAskAi,
  onApplyProposedCode,
  onDiscardProposal,
}: AiAssistantWorkspaceProps) {
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [isSavingKey, setIsSavingKey] = useState(false);
  const [isDeletingKey, setIsDeletingKey] = useState(false);
  const [localKeyError, setLocalKeyError] = useState<string | null>(null);

  const [consented, setConsented] = useState(false);
  const [selectedTaskKind, setSelectedTaskKind] = useState<string>(QUICK_ACTIONS[0].taskKind);
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    const configuredModel = keyStatus?.model;
    if (configuredModel === 'gemini-2.5-flash' || configuredModel === 'gemini-2.5-pro') {
      return configuredModel;
    }
    return 'gemini-2.5-flash';
  });
  const [prompt, setPrompt] = useState<string>('');
  const [previewMode, setPreviewMode] = useState<CodePreviewMode>('side-by-side');

  const isKeyConfigured = Boolean(keyStatus?.configured);
  const currentLines = useMemo(() => splitLines(currentFirmwareCode), [currentFirmwareCode]);
  const proposedCode = lastResponse?.proposedFirmwareCode ?? null;
  const hasProposedCode = typeof proposedCode === 'string' && proposedCode.trim().length > 0;
  const proposedLines = useMemo(
    () => (hasProposedCode && proposedCode ? splitLines(proposedCode) : []),
    [hasProposedCode, proposedCode]
  );

  const diffData = useMemo(() => {
    if (!hasProposedCode) {
      return { lines: [] as UnifiedDiffLine[], added: 0, removed: 0 };
    }
    const lines = computeLineDiff(currentLines, proposedLines);
    let added = 0;
    let removed = 0;
    for (const entry of lines) {
      if (entry.kind === 'added') added += 1;
      else if (entry.kind === 'removed') removed += 1;
    }
    return { lines, added, removed };
  }, [hasProposedCode, currentLines, proposedLines]);

  const canAsk =
    isKeyConfigured && consented && prompt.trim().length > 0 && !isLoading;

  const askDisabledReason = useMemo(() => {
    if (isLoading) return 'Waiting for Google Gemini response...';
    if (!isKeyConfigured) return 'Save a Gemini API key in Windows Credential Manager to enable.';
    if (!consented) return 'Confirm the explicit context-sharing consent checkbox above.';
    if (prompt.trim().length === 0) return 'Enter a question or select a quick engineering action.';
    return null;
  }, [isLoading, isKeyConfigured, consented, prompt]);

  const handleSaveApiKey = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (!trimmed || isSavingKey) return;

    // Clear secret input immediately so credentials never remain in UI state or DOM.
    setApiKeyInput('');
    setLocalKeyError(null);
    setIsSavingKey(true);
    try {
      await onSaveApiKey(trimmed);
    } catch (err) {
      setLocalKeyError(err instanceof Error ? err.message : 'Failed to store API key.');
    } finally {
      setIsSavingKey(false);
    }
  };

  const handleDeleteApiKey = async () => {
    if (isDeletingKey) return;
    setLocalKeyError(null);
    setIsDeletingKey(true);
    try {
      await onDeleteApiKey();
      setConsented(false);
    } catch (err) {
      setLocalKeyError(err instanceof Error ? err.message : 'Failed to remove API key.');
    } finally {
      setIsDeletingKey(false);
    }
  };

  const handleSelectQuickAction = (action: QuickActionPreset) => {
    setSelectedTaskKind(action.taskKind);
    if (prompt.trim().length === 0 || PRESET_PROMPTS.has(prompt.trim())) {
      setPrompt(action.defaultPrompt);
    }
  };

  const handleAskSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canAsk) return;
    try {
      await onAskAi(selectedTaskKind, prompt.trim(), selectedModel, consented);
    } catch {
      // Parent store surfaces request errors via the errorMessage prop.
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-slate-100">
            <Sparkles className="h-5 w-5 text-cyan-500" />
            Optional AI Assistant (Google Gemini)
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Opt-in electronics engineering copilot with OS keyring storage and mandatory diff review before any file change.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${
              isKeyConfigured
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {isKeyConfigured ? (
              <>
                <ShieldCheck className="h-3.5 w-3.5" />
                Configured in Windows Credential Manager
              </>
            ) : (
              <>
                <WifiOff className="h-3.5 w-3.5" />
                Not Configured — Offline Mode
              </>
            )}
          </span>
        </div>
      </div>

      {/* Active Project Context Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <div className="flex items-center gap-1.5">
            <Cpu className="h-3.5 w-3.5 text-cyan-500" />
            <span className="text-slate-500 dark:text-slate-400">Project:</span>
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {hasActiveProject && projectName ? projectName : 'No active project open'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 font-mono text-[11px]">
            <span className="text-slate-500 dark:text-slate-400">Board:</span>
            <span className="text-slate-700 dark:text-slate-300">
              {boardFqbn ?? 'Unassigned'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 font-mono text-[11px]">
            <FileCode2 className="h-3.5 w-3.5 text-slate-400" />
            <span className="text-slate-600 dark:text-slate-300">
              {currentLines.length} firmware {currentLines.length === 1 ? 'line' : 'lines'}
            </span>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
            validationIssueCount > 0
              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {validationIssueCount > 0 ? (
            <>
              <AlertTriangle className="h-3 w-3" />
              {validationIssueCount} validation {validationIssueCount === 1 ? 'issue' : 'issues'}
            </>
          ) : (
            <>
              <CheckCircle2 className="h-3 w-3" />
              0 validation issues
            </>
          )}
        </span>
      </div>

      {/* 1. Offline-First & Windows Credential Manager Card */}
      <section className="rounded-lg border border-slate-300 bg-white p-5 text-xs shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Lock className="h-4 w-4 text-emerald-500" />
              Offline-First Guarantee &amp; Windows Credential Manager
            </h2>
            <p className="text-slate-600 dark:text-slate-300">
              Core electronics design (3D Lab &amp; 2D Circuit), electrical validation, local{' '}
              <code className="font-mono">arduino-cli</code> compilation, and ATmega328P firmware
              simulation work <strong className="font-semibold text-emerald-700 dark:text-emerald-400">100% offline with zero AI credentials</strong>.
            </p>
          </div>

          <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] dark:border-slate-800 dark:bg-slate-950">
            <div className="text-slate-500 dark:text-slate-400">
              Status:{' '}
              <span
                className={
                  isKeyConfigured
                    ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                    : 'font-semibold text-slate-700 dark:text-slate-300'
                }
              >
                {isKeyConfigured
                  ? 'Configured in Windows Credential Manager'
                  : 'Not Configured — Offline Mode'}
              </span>
            </div>
            <div className="mt-0.5 text-slate-500 dark:text-slate-400">
              Provider: {keyStatus?.provider ?? 'Google Gemini'} • Backend:{' '}
              {keyStatus?.storageBackend ?? 'Windows Credential Manager (OS Keyring)'}
            </div>
          </div>
        </div>

        {!isNativeRuntime && (
          <div className="mt-3 flex items-center gap-2 rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>
              Running in web preview mode. Secure Windows Credential Manager storage and native Gemini requests require the Tauri desktop runtime.
            </span>
          </div>
        )}

        {/* API Key Entry Form */}
        <form onSubmit={(e) => void handleSaveApiKey(e)} className="mt-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="flex-1 space-y-1">
              <span className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                <KeyRound className="h-3.5 w-3.5 text-cyan-500" />
                Google Gemini API Key
              </span>
              <input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  isKeyConfigured
                    ? 'Enter a new Gemini API key to replace the stored credential...'
                    : 'Paste your Gemini API key (stored only in Windows Credential Manager)...'
                }
                autoComplete="off"
                spellCheck={false}
                disabled={isSavingKey || isDeletingKey}
                className="w-full rounded border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </label>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="submit"
                disabled={apiKeyInput.trim().length === 0 || isSavingKey || isDeletingKey}
                className="inline-flex items-center gap-1.5 rounded bg-cyan-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isSavingKey ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                Save Key
              </button>

              <button
                type="button"
                onClick={() => void handleDeleteApiKey()}
                disabled={!isKeyConfigured || isDeletingKey || isSavingKey}
                className="inline-flex items-center gap-1.5 rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40 dark:text-rose-300"
              >
                {isDeletingKey ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Remove Key
              </button>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Keys are written directly to the OS credential vault, cleared from memory immediately on save, never persisted into{' '}
            <code className="font-mono">project.json</code> or SQLite, and never displayed back in the UI.
          </p>

          {localKeyError && (
            <div
              role="alert"
              className="flex items-center gap-1.5 rounded border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{localKeyError}</span>
            </div>
          )}
        </form>

        {/* Explicit Opt-In Consent Checkbox */}
        <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800">
          <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-slate-200 bg-slate-50 p-3 transition hover:border-cyan-500/50 dark:border-slate-800 dark:bg-slate-950/60">
            <input
              type="checkbox"
              checked={consented}
              onChange={(e) => setConsented(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-cyan-600 dark:border-slate-600"
            />
            <span className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
              <strong className="font-semibold">
                I consent to sending the active project&apos;s canonical circuit &amp; firmware context to the Google Gemini API.
              </strong>{' '}
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                No network requests are made until you explicitly consent and submit a prompt below.
              </span>
            </span>
          </label>
        </div>
      </section>

      {/* 2. Quick Engineering Actions + Prompt Bar */}
      <section className="rounded-lg border border-slate-300 bg-white p-5 text-xs shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Zap className="h-4 w-4 text-cyan-500" />
              Engineering Actions &amp; Prompt
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Choose a structured electronics task or enter a custom engineering prompt.
            </p>
          </div>

          <label className="flex items-center gap-2">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Model:</span>
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              disabled={isLoading}
              aria-label="Gemini Model"
              className="rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {GEMINI_MODELS.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Quick Action Chips */}
        <div className="mt-3.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {QUICK_ACTIONS.map((action) => {
            const isSelected = selectedTaskKind === action.taskKind;
            return (
              <button
                key={action.taskKind}
                type="button"
                disabled={isLoading}
                onClick={() => handleSelectQuickAction(action)}
                className={`rounded-md border px-3 py-2 text-left transition ${
                  isSelected
                    ? 'border-cyan-500 bg-cyan-500/10 text-cyan-900 dark:border-cyan-400 dark:bg-cyan-500/15 dark:text-cyan-100'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800/80'
                }`}
              >
                <div className="flex items-center justify-between gap-1 font-semibold">
                  <span>{action.label}</span>
                  {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-cyan-500" />}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {action.description}
                </div>
              </button>
            );
          })}
        </div>

        {/* Prompt Form */}
        <form onSubmit={(e) => void handleAskSubmit(e)} className="mt-4 space-y-3">
          <label className="block space-y-1.5">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Engineering Prompt
            </span>
            <textarea
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              disabled={isLoading}
              placeholder="Ask Gemini to explain your circuit, fix compiler or electrical validation issues, draft Arduino code, or review wiring..."
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {askDisabledReason ? (
                <span className="inline-flex items-center gap-1.5">
                  <AlertCircle className="h-3.5 w-3.5 text-amber-500" />
                  {askDisabledReason}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Ready to send canonical context using <code className="font-mono">{selectedModel}</code>
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={!canAsk}
              className="inline-flex items-center gap-2 rounded bg-cyan-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Asking Gemini...
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  Ask Gemini
                </>
              )}
            </button>
          </div>
        </form>

        {/* Error Display */}
        {errorMessage && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-md border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-0.5">
              <div className="font-semibold">AI Request Error</div>
              <div className="whitespace-pre-wrap font-mono text-[11px]">{errorMessage}</div>
            </div>
          </div>
        )}
      </section>

      {/* 3. Mandatory Proposal Review & Explicit Confirmation Card */}
      {lastResponse && (
        <section className="space-y-4 rounded-lg border border-slate-300 bg-white p-5 text-xs shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Sparkles className="h-4 w-4 text-cyan-500" />
              Assistant Analysis &amp; Proposal Review
            </h2>

            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                Model: {lastResponse.modelUsed}
              </span>
              {lastResponse.requiresUserConfirmation && (
                <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
                  <ShieldAlert className="h-3 w-3" />
                  Confirmation Required
                </span>
              )}
            </div>
          </div>

          {/* Explanation */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Engineering Explanation
            </div>
            <div className="whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-200">
              {lastResponse.explanation}
            </div>
          </div>

          {/* Suggested Actions Checklist */}
          {lastResponse.suggestedActions.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <Wrench className="h-3.5 w-3.5 text-cyan-500" />
                Suggested Engineering Actions ({lastResponse.suggestedActions.length})
              </div>
              <ul className="space-y-1.5">
                {lastResponse.suggestedActions.map((action, index) => (
                  <li
                    key={`${index}-${action.slice(0, 24)}`}
                    className="flex items-start gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-200"
                  >
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    <span>{action}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Proposed Firmware Code Diff Preview + Mandatory Confirmation Controls */}
          {hasProposedCode && proposedCode && (
            <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              {/* Explicit Safety Banner */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-500/50 bg-amber-500/10 px-3.5 py-2.5 text-amber-900 dark:text-amber-200">
                <div className="flex items-center gap-2 font-semibold">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>Review before applying — AI never silently overwrites project files</span>
                </div>
                <div className="flex items-center gap-2 font-mono text-[11px]">
                  <span className="rounded bg-slate-900/10 px-2 py-0.5 dark:bg-slate-950/60">
                    Current: {currentLines.length} lines
                  </span>
                  <span className="rounded bg-slate-900/10 px-2 py-0.5 dark:bg-slate-950/60">
                    Proposed: {proposedLines.length} lines
                  </span>
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-800 dark:text-emerald-300">
                    +{diffData.added}
                  </span>
                  <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-rose-800 dark:text-rose-300">
                    -{diffData.removed}
                  </span>
                </div>
              </div>

              {/* View Mode Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                  <Code2 className="h-4 w-4 text-cyan-500" />
                  Proposed Firmware Preview
                </div>

                <div className="inline-flex rounded border border-slate-300 bg-slate-100 p-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-950">
                  <button
                    type="button"
                    onClick={() => setPreviewMode('side-by-side')}
                    className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium transition ${
                      previewMode === 'side-by-side'
                        ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <Columns2 className="h-3 w-3" />
                    Side-by-Side
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode('unified')}
                    className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium transition ${
                      previewMode === 'unified'
                        ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <FileDiff className="h-3 w-3" />
                    Unified Diff
                  </button>
                </div>
              </div>

              {/* Code Preview Container */}
              {previewMode === 'side-by-side' ? (
                <div className="grid gap-3 lg:grid-cols-2">
                  {/* Before (Current Firmware) */}
                  <div className="flex flex-col overflow-hidden rounded-md border border-slate-300 dark:border-slate-700">
                    <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100 px-3 py-1.5 font-mono text-[11px] dark:border-slate-800 dark:bg-slate-800/80">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        Before — Current Editor Code
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {currentLines.length} lines
                      </span>
                    </div>
                    <pre className="max-h-80 overflow-auto bg-slate-50 p-3 font-mono text-[11px] leading-5 text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                      {currentLines.length === 0 ? (
                        <span className="italic text-slate-400 dark:text-slate-500">
                          (Empty firmware file)
                        </span>
                      ) : (
                        currentLines.map((line, index) => (
                          <div key={`before-${index}`} className="flex gap-3">
                            <span className="w-8 shrink-0 select-none text-right text-slate-400 dark:text-slate-600">
                              {index + 1}
                            </span>
                            <span className="whitespace-pre">{line}</span>
                          </div>
                        ))
                      )}
                    </pre>
                  </div>

                  {/* After (Proposed Firmware) */}
                  <div className="flex flex-col overflow-hidden rounded-md border border-cyan-500/50 dark:border-cyan-500/40">
                    <div className="flex items-center justify-between border-b border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 font-mono text-[11px]">
                      <span className="font-semibold text-cyan-800 dark:text-cyan-200">
                        After — Proposed Firmware Code
                      </span>
                      <span className="text-cyan-700 dark:text-cyan-300">
                        {proposedLines.length} lines
                      </span>
                    </div>
                    <pre className="max-h-80 overflow-auto bg-slate-50 p-3 font-mono text-[11px] leading-5 text-slate-800 dark:bg-slate-950 dark:text-slate-100">
                      {proposedLines.map((line, index) => (
                        <div key={`after-${index}`} className="flex gap-3">
                          <span className="w-8 shrink-0 select-none text-right text-slate-400 dark:text-slate-600">
                            {index + 1}
                          </span>
                          <span className="whitespace-pre">{line}</span>
                        </div>
                      ))}
                    </pre>
                  </div>
                </div>
              ) : (
                <div className="overflow-hidden rounded-md border border-slate-300 dark:border-slate-700">
                  <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100 px-3 py-1.5 font-mono text-[11px] dark:border-slate-800 dark:bg-slate-800/80">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      Unified Line Diff (Current → Proposed)
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      +{diffData.added} / -{diffData.removed}
                    </span>
                  </div>
                  <pre className="max-h-80 overflow-auto bg-slate-50 p-2 font-mono text-[11px] leading-5 dark:bg-slate-950">
                    {diffData.lines.map((entry, idx) => {
                      const rowStyle =
                        entry.kind === 'added'
                          ? 'bg-emerald-500/15 text-emerald-900 dark:text-emerald-200'
                          : entry.kind === 'removed'
                            ? 'bg-rose-500/15 text-rose-900 dark:text-rose-200'
                            : 'text-slate-700 dark:text-slate-300';
                      const marker =
                        entry.kind === 'added' ? '+' : entry.kind === 'removed' ? '-' : ' ';
                      return (
                        <div key={`diff-${idx}`} className={`flex gap-2 px-1 ${rowStyle}`}>
                          <span className="w-7 shrink-0 select-none text-right text-slate-400 dark:text-slate-600">
                            {entry.beforeLine ?? ''}
                          </span>
                          <span className="w-7 shrink-0 select-none text-right text-slate-400 dark:text-slate-600">
                            {entry.afterLine ?? ''}
                          </span>
                          <span className="w-3 shrink-0 select-none font-bold">{marker}</span>
                          <span className="whitespace-pre">{entry.text}</span>
                        </div>
                      );
                    })}
                  </pre>
                </div>
              )}

              {/* Explicit Confirmation Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {hasActiveProject
                    ? 'Applying updates the firmware editor buffer so you can compile, inspect, and save when ready.'
                    : 'Open or create a project first to apply proposed firmware into the editor.'}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onDiscardProposal}
                    className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <X className="h-3.5 w-3.5" />
                    Discard Proposal
                  </button>

                  <button
                    type="button"
                    disabled={!hasActiveProject}
                    onClick={() => onApplyProposedCode(proposedCode)}
                    className="inline-flex items-center gap-1.5 rounded bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Apply Firmware to Editor
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
