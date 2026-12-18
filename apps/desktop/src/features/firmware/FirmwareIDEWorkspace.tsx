import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileCode2,
  FilePlus2,
  FileText,
  FolderOpen,
  Hammer,
  Info,
  Loader2,
  Save,
  Send,
  Terminal,
  Trash2,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { initOfflineMonaco, monaco } from './monacoSetup';
import { FIRMWARE_TEMPLATES, type FirmwareTemplate } from './templates';

// Ensure Monaco offline worker & loader configuration runs before any Editor instance mounts.
initOfflineMonaco();

export interface CompilerDiagnosticUI {
  file?: string | null;
  line?: number | null;
  column?: number | null;
  severity: string;
  message: string;
}

export interface FirmwareFileItem {
  relativePath: string;
  name: string;
  sizeBytes: number;
}

export interface FirmwareIDEWorkspaceProps {
  projectName: string;
  boardFqbn: string;
  theme: 'dark' | 'light';
  files: FirmwareFileItem[];
  activeFilePath: string;
  code: string;
  isDirty: boolean;
  isCompiling: boolean;
  compileSucceeded: boolean | null;
  buildOutput: string;
  diagnostics: CompilerDiagnosticUI[];
  serialOutput: string;
  serialBaudRate: number;
  isSimRunning: boolean;
  onSelectFile: (relativePath: string) => void;
  onCreateFile: (fileName: string) => void;
  onChangeCode: (value: string) => void;
  onSave: () => void;
  onCompile: () => void;
  onSendSerial: (text: string) => void;
  onClearSerial: () => void;
}

type BottomInspectorTab = 'build' | 'diagnostics' | 'serial';
type CreateTargetDir = 'firmware/src' | 'firmware/include';

const ALLOWED_EXTENSIONS = ['.cpp', '.h', '.hpp', '.c', '.ino'] as const;

function detectMonacoLanguage(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.json')) return 'json';
  if (
    lower.endsWith('.cpp') ||
    lower.endsWith('.cc') ||
    lower.endsWith('.cxx') ||
    lower.endsWith('.h') ||
    lower.endsWith('.hpp') ||
    lower.endsWith('.c') ||
    lower.endsWith('.ino')
  ) {
    return 'cpp';
  }
  return 'cpp';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function normalizePathSlashes(input: string): string {
  return input.replace(/\\/g, '/').toLowerCase();
}

function getBaseName(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  const idx = normalized.lastIndexOf('/');
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

function diagnosticMatchesActiveFile(
  diagnostic: CompilerDiagnosticUI,
  activeFilePath: string
): boolean {
  if (!diagnostic.file || diagnostic.file.trim().length === 0) {
    return true;
  }
  const diagNorm = normalizePathSlashes(diagnostic.file);
  const activeNorm = normalizePathSlashes(activeFilePath);
  if (diagNorm === activeNorm || diagNorm.endsWith(`/${activeNorm}`) || activeNorm.endsWith(`/${diagNorm}`)) {
    return true;
  }
  return getBaseName(diagNorm) === getBaseName(activeNorm);
}

function mapSeverityToMonaco(severity: string): monaco.MarkerSeverity {
  const norm = severity.toLowerCase();
  if (norm === 'error' || norm === 'fatal') {
    return monaco.MarkerSeverity.Error;
  }
  if (norm === 'warning' || norm === 'warn') {
    return monaco.MarkerSeverity.Warning;
  }
  return monaco.MarkerSeverity.Info;
}

export function FirmwareIDEWorkspace({
  projectName,
  boardFqbn,
  theme,
  files,
  activeFilePath,
  code,
  isDirty,
  isCompiling,
  compileSucceeded,
  buildOutput,
  diagnostics,
  serialOutput,
  serialBaudRate,
  isSimRunning,
  onSelectFile,
  onCreateFile,
  onChangeCode,
  onSave,
  onCompile,
  onSendSerial,
  onClearSerial,
}: FirmwareIDEWorkspaceProps) {
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  const serialLogRef = useRef<HTMLPreElement | null>(null);
  const templateMenuRef = useRef<HTMLDivElement | null>(null);

  const [editorReady, setEditorReady] = useState(false);
  const [bottomTab, setBottomTab] = useState<BottomInspectorTab>('build');
  const [bottomCollapsed, setBottomCollapsed] = useState(false);

  // Template dropdown + inline confirmation state
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [pendingTemplate, setPendingTemplate] = useState<FirmwareTemplate | null>(null);

  // Inline "+ New File" creation state
  const [isCreatingFile, setIsCreatingFile] = useState(false);
  const [newFileDir, setNewFileDir] = useState<CreateTargetDir>('firmware/src');
  const [newFileName, setNewFileName] = useState('');
  const [newFileError, setNewFileError] = useState<string | null>(null);

  // Serial Monitor TX input state
  const [serialInput, setSerialInput] = useState('');
  const [appendNewline, setAppendNewline] = useState(false);
  const [autoScrollSerial, setAutoScrollSerial] = useState(true);

  const activeFileName = useMemo(
    () => getBaseName(activeFilePath || 'main.cpp'),
    [activeFilePath]
  );

  const editorLanguage = useMemo(
    () => detectMonacoLanguage(activeFilePath),
    [activeFilePath]
  );

  const errorCount = useMemo(
    () => diagnostics.filter((d) => d.severity.toLowerCase() === 'error' || d.severity.toLowerCase() === 'fatal').length,
    [diagnostics]
  );

  const warningCount = useMemo(
    () => diagnostics.filter((d) => d.severity.toLowerCase() === 'warning' || d.severity.toLowerCase() === 'warn').length,
    [diagnostics]
  );

  const sortedFiles = useMemo(() => {
    return [...files].sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  }, [files]);

  // Close template dropdown on outside click
  useEffect(() => {
    if (!templateMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        templateMenuRef.current &&
        !templateMenuRef.current.contains(event.target as Node)
      ) {
        setTemplateMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [templateMenuOpen]);

  // Auto-scroll serial output when new data arrives
  useEffect(() => {
    if (autoScrollSerial && serialLogRef.current) {
      serialLogRef.current.scrollTop = serialLogRef.current.scrollHeight;
    }
  }, [serialOutput, autoScrollSerial, bottomTab]);

  // Sync real compiler diagnostics into Monaco model markers
  useEffect(() => {
    if (!editorReady) return;
    const editor = editorRef.current;
    if (!editor) return;
    const model = editor.getModel();
    if (!model) return;

    const lineCount = Math.max(1, model.getLineCount());
    const markers: monaco.editor.IMarkerData[] = diagnostics
      .filter((diag) => diagnosticMatchesActiveFile(diag, activeFilePath))
      .map((diag) => {
        const rawLine = typeof diag.line === 'number' && diag.line > 0 ? diag.line : 1;
        const clampedLine = Math.min(rawLine, lineCount);
        const maxCol = Math.max(2, model.getLineMaxColumn(clampedLine));
        const rawCol = typeof diag.column === 'number' && diag.column > 0 ? diag.column : 1;
        const clampedCol = Math.min(rawCol, maxCol);

        return {
          severity: mapSeverityToMonaco(diag.severity),
          message: diag.message,
          source: 'arduino-cli',
          startLineNumber: clampedLine,
          startColumn: clampedCol,
          endLineNumber: clampedLine,
          endColumn: Math.min(maxCol, Math.max(clampedCol + 1, maxCol)),
        };
      });

    monaco.editor.setModelMarkers(model, 'arduino-cli', markers);

    return () => {
      if (!model.isDisposed()) {
        monaco.editor.setModelMarkers(model, 'arduino-cli', []);
      }
    };
  }, [diagnostics, activeFilePath, editorReady, code]);

  const handleEditorMount: OnMount = useCallback((editor) => {
    editorRef.current = editor;
    setEditorReady(true);

    // Bind Ctrl+S / Cmd+S inside Monaco directly to onSave
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      onSaveRef.current();
    });
  }, []);

  const jumpToDiagnostic = useCallback(
    (diag: CompilerDiagnosticUI) => {
      // If diagnostic references another project file, switch to it first
      if (diag.file && !diagnosticMatchesActiveFile(diag, activeFilePath)) {
        const diagBase = getBaseName(diag.file).toLowerCase();
        const match = files.find(
          (f) =>
            normalizePathSlashes(f.relativePath).endsWith(normalizePathSlashes(diag.file ?? '')) ||
            f.name.toLowerCase() === diagBase
        );
        if (match) {
          onSelectFile(match.relativePath);
        }
      }

      const editor = editorRef.current;
      if (!editor) return;
      const model = editor.getModel();
      const maxLine = model ? Math.max(1, model.getLineCount()) : 1;
      const targetLine = Math.min(
        Math.max(1, typeof diag.line === 'number' ? diag.line : 1),
        maxLine
      );
      const targetCol = Math.max(1, typeof diag.column === 'number' ? diag.column : 1);

      editor.revealLineInCenter(targetLine);
      editor.setPosition({ lineNumber: targetLine, column: targetCol });
      editor.focus();
    },
    [activeFilePath, files, onSelectFile]
  );

  const handleConfirmCreateFile = () => {
    const trimmed = newFileName.trim();
    if (!trimmed) {
      setNewFileError('Enter a filename (e.g. sensor.cpp or config.h).');
      return;
    }
    if (trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\')) {
      setNewFileError('Use a simple filename without path separators.');
      return;
    }
    if (!/^[A-Za-z0-9_.-]+$/.test(trimmed)) {
      setNewFileError('Only letters, numbers, "_", "-", and "." are allowed.');
      return;
    }

    const lower = trimmed.toLowerCase();
    const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    const finalName = hasAllowedExt
      ? trimmed
      : newFileDir === 'firmware/include'
        ? `${trimmed}.h`
        : `${trimmed}.cpp`;

    const relativePath = `${newFileDir}/${finalName}`;
    onCreateFile(relativePath);
    setNewFileName('');
    setNewFileError(null);
    setIsCreatingFile(false);
  };

  const handleSelectTemplate = (template: FirmwareTemplate) => {
    setTemplateMenuOpen(false);
    setPendingTemplate(template);
  };

  const handleConfirmTemplateApply = () => {
    if (!pendingTemplate) return;
    onChangeCode(pendingTemplate.code);
    setPendingTemplate(null);
  };

  const handleSendSerialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!serialInput.trim() && serialInput.length === 0) return;
    const payload = appendNewline ? `${serialInput}\n` : serialInput;
    onSendSerial(payload);
    setSerialInput('');
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-slate-300 bg-white text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100">
      {/* Top IDE Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex min-w-0 items-center gap-2">
          <FileCode2 className="h-4 w-4 shrink-0 text-cyan-500" />
          <span className="truncate text-xs font-bold tracking-tight text-slate-800 dark:text-slate-100">
            {projectName}
          </span>
          <span className="text-slate-400 dark:text-slate-600">/</span>
          <span
            className="truncate font-mono text-xs font-semibold text-cyan-700 dark:text-cyan-400"
            title={activeFilePath}
          >
            {activeFilePath || activeFileName}
          </span>
          {isDirty && (
            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
              Modified
            </span>
          )}
          <span className="hidden items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 font-mono text-[10px] text-slate-600 sm:inline-flex dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
            <Cpu className="h-3 w-3 text-cyan-500" />
            {boardFqbn}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Templates Dropdown */}
          <div className="relative" ref={templateMenuRef}>
            <button
              type="button"
              onClick={() => setTemplateMenuOpen((open) => !open)}
              className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              title="Insert an authentic Arduino Uno firmware template"
            >
              <BookOpen className="h-3.5 w-3.5 text-cyan-500" />
              Templates
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>

            {templateMenuOpen && (
              <div className="absolute right-0 z-30 mt-1.5 w-80 rounded-lg border border-slate-300 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                <div className="border-b border-slate-200 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800">
                  Arduino Uno C++ Templates
                </div>
                <div className="mt-1 space-y-1">
                  {FIRMWARE_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleSelectTemplate(tpl)}
                      className="w-full rounded-md px-2.5 py-2 text-left transition hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {tpl.name}
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                        {tpl.description}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {tpl.recommendedPins.map((pinHint) => (
                          <span
                            key={pinHint}
                            className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-cyan-300"
                          >
                            {pinHint}
                          </span>
                        ))}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Save Button */}
          <button
            type="button"
            onClick={onSave}
            disabled={!isDirty}
            title="Save active firmware file (Ctrl+S)"
            className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            <Save className="h-3.5 w-3.5 text-cyan-500" />
            Save
            <span className="hidden font-mono text-[10px] font-normal text-slate-400 md:inline">
              Ctrl+S
            </span>
          </button>

          {/* Compile Button */}
          <button
            type="button"
            onClick={onCompile}
            disabled={isCompiling}
            title="Compile firmware using external arduino-cli toolchain"
            className="inline-flex items-center gap-1.5 rounded bg-cyan-600 px-3 py-1 text-xs font-semibold text-white transition hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isCompiling ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Hammer className="h-3.5 w-3.5" />
            )}
            {isCompiling ? 'Compiling...' : 'Compile'}
          </button>

          {/* Real Compiler Status Badge (never faked) */}
          {compileSucceeded === true && !isCompiling && (
            <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Build OK
            </span>
          )}
          {compileSucceeded === false && !isCompiling && (
            <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-2 py-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
              <XCircle className="h-3.5 w-3.5" />
              Build Failed
              {errorCount > 0 ? ` (${errorCount})` : ''}
            </span>
          )}

          {/* Offline Monaco Indicator */}
          <span
            className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
            title="Monaco Editor workers and language bundle are served 100% locally with zero CDN calls"
          >
            <WifiOff className="h-3 w-3" />
            Monaco Offline
          </span>
        </div>
      </div>

      {/* Inline Template Replacement Confirmation Banner */}
      {pendingTemplate && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
            <span>
              Replace contents of <strong className="font-mono">{activeFileName}</strong> with
              template <strong>{pendingTemplate.name}</strong>? Unsaved edits in this buffer will be
              overwritten.
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleConfirmTemplateApply}
              className="inline-flex items-center gap-1 rounded bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-500"
            >
              <Check className="h-3.5 w-3.5" />
              Replace Code
            </button>
            <button
              type="button"
              onClick={() => setPendingTemplate(null)}
              className="inline-flex items-center gap-1 rounded border border-amber-500/40 px-2.5 py-1 text-xs font-medium hover:bg-amber-500/15"
            >
              <X className="h-3.5 w-3.5" />
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Main Split Body: Left File Explorer + Center Monaco & Bottom Build/Serial Panel */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Slim Firmware File Explorer */}
        <aside className="flex w-56 shrink-0 flex-col border-r border-slate-300 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="flex items-center justify-between border-b border-slate-200 px-2.5 py-2 dark:border-slate-800">
            <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <FolderOpen className="h-3.5 w-3.5 text-cyan-500" />
              Firmware Files
            </span>
            <button
              type="button"
              onClick={() => {
                setIsCreatingFile((prev) => !prev);
                setNewFileError(null);
              }}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-cyan-700 transition hover:bg-cyan-500/15 dark:text-cyan-400"
              title="Create a new .cpp or .h file"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              New
            </button>
          </div>

          {/* Inline "+ New File" Form */}
          {isCreatingFile && (
            <div className="border-b border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-950">
              <div className="mb-1.5 flex items-center gap-1 text-[10px]">
                <button
                  type="button"
                  onClick={() => setNewFileDir('firmware/src')}
                  className={`flex-1 rounded px-1.5 py-0.5 font-mono font-medium transition ${
                    newFileDir === 'firmware/src'
                      ? 'bg-cyan-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  src/
                </button>
                <button
                  type="button"
                  onClick={() => setNewFileDir('firmware/include')}
                  className={`flex-1 rounded px-1.5 py-0.5 font-mono font-medium transition ${
                    newFileDir === 'firmware/include'
                      ? 'bg-cyan-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  include/
                </button>
              </div>
              <input
                type="text"
                value={newFileName}
                onChange={(e) => {
                  setNewFileName(e.target.value);
                  if (newFileError) setNewFileError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleConfirmCreateFile();
                  } else if (e.key === 'Escape') {
                    setIsCreatingFile(false);
                    setNewFileError(null);
                  }
                }}
                placeholder={newFileDir === 'firmware/include' ? 'pins.h' : 'sensor.cpp'}
                aria-label="New firmware file name"
                autoFocus
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              {newFileError && (
                <p className="mt-1 text-[10px] text-rose-600 dark:text-rose-400">{newFileError}</p>
              )}
              <div className="mt-1.5 flex items-center justify-end gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreatingFile(false);
                    setNewFileError(null);
                  }}
                  className="rounded px-2 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmCreateFile}
                  className="rounded bg-cyan-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-cyan-500"
                >
                  Create
                </button>
              </div>
            </div>
          )}

          {/* File List */}
          <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
            {sortedFiles.length === 0 ? (
              <div className="px-2 py-4 text-center text-[11px] text-slate-500">
                No firmware files indexed yet.
              </div>
            ) : (
              sortedFiles.map((file) => {
                const isActive =
                  normalizePathSlashes(file.relativePath) === normalizePathSlashes(activeFilePath);
                const isCode =
                  file.name.endsWith('.cpp') ||
                  file.name.endsWith('.h') ||
                  file.name.endsWith('.hpp') ||
                  file.name.endsWith('.c') ||
                  file.name.endsWith('.ino');

                return (
                  <button
                    key={file.relativePath}
                    type="button"
                    onClick={() => onSelectFile(file.relativePath)}
                    title={file.relativePath}
                    className={`flex w-full items-center justify-between gap-1.5 rounded px-2 py-1.5 text-left transition ${
                      isActive
                        ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-300'
                        : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      {isCode ? (
                        <FileCode2 className="h-3.5 w-3.5 shrink-0 text-cyan-500" />
                      ) : (
                        <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 truncate font-mono text-xs font-medium">
                          <span className="truncate">{file.name}</span>
                          {isActive && isDirty && (
                            <span
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500"
                              title="Unsaved changes"
                            />
                          )}
                        </div>
                        <div className="truncate font-mono text-[10px] text-slate-400 dark:text-slate-500">
                          {file.relativePath}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-slate-400">
                      {formatBytes(file.sizeBytes)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Center Editor + Bottom Output Split */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Monaco Editor Container */}
          <div className="relative min-h-[200px] flex-1 bg-white dark:bg-[#1e1e1e]">
            <Editor
              path={activeFilePath || 'firmware/src/main.cpp'}
              language={editorLanguage}
              theme={theme === 'dark' ? 'vs-dark' : 'vs'}
              value={code}
              onChange={(val) => onChangeCode(val ?? '')}
              onMount={handleEditorMount}
              loading={
                <div className="flex h-full items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin text-cyan-500" />
                  Initializing offline Monaco editor...
                </div>
              }
              options={{
                minimap: { enabled: true },
                bracketPairColorization: { enabled: true },
                fontSize: 13,
                fontFamily: '"Cascadia Code", "JetBrains Mono", Consolas, monospace',
                tabSize: 2,
                insertSpaces: true,
                automaticLayout: true,
                scrollBeyondLastLine: false,
                smoothScrolling: true,
                cursorBlinking: 'smooth',
                renderWhitespace: 'selection',
                wordWrap: 'off',
              }}
            />
          </div>

          {/* Bottom Split Panel: Build Output, Diagnostics, Serial Monitor */}
          <section
            className={`flex shrink-0 flex-col border-t border-slate-300 bg-slate-50 dark:border-slate-800 dark:bg-slate-900 ${
              bottomCollapsed ? 'h-9' : 'h-60'
            }`}
          >
            {/* Panel Tab Header */}
            <div className="flex h-9 shrink-0 items-center justify-between border-b border-slate-200 px-2 dark:border-slate-800">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setBottomTab('build');
                    setBottomCollapsed(false);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition ${
                    bottomTab === 'build' && !bottomCollapsed
                      ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                      : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  <Hammer className="h-3.5 w-3.5" />
                  Build Output
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setBottomTab('diagnostics');
                    setBottomCollapsed(false);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition ${
                    bottomTab === 'diagnostics' && !bottomCollapsed
                      ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                      : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  <AlertCircle className="h-3.5 w-3.5" />
                  Diagnostics
                  <span
                    className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                      errorCount > 0
                        ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                        : warningCount > 0
                          ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                          : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {diagnostics.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setBottomTab('serial');
                    setBottomCollapsed(false);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition ${
                    bottomTab === 'serial' && !bottomCollapsed
                      ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                      : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  <Terminal className="h-3.5 w-3.5" />
                  Serial Monitor
                  <span className="font-mono text-[10px] text-slate-400">
                    {serialBaudRate}
                  </span>
                  {isSimRunning && (
                    <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500" title="Simulation running" />
                  )}
                </button>
              </div>

              <div className="flex items-center gap-2">
                {bottomTab === 'serial' && !bottomCollapsed && (
                  <>
                    <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <input
                        type="checkbox"
                        checked={autoScrollSerial}
                        onChange={(e) => setAutoScrollSerial(e.target.checked)}
                        className="accent-cyan-600"
                      />
                      Auto-scroll
                    </label>
                    <button
                      type="button"
                      onClick={onClearSerial}
                      className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800"
                      title="Clear Serial Monitor output"
                    >
                      <Trash2 className="h-3 w-3" />
                      Clear
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setBottomCollapsed((c) => !c)}
                  className="rounded p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
                  title={bottomCollapsed ? 'Expand output panel' : 'Collapse output panel'}
                >
                  {bottomCollapsed ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* Panel Body */}
            {!bottomCollapsed && (
              <div className="min-h-0 flex-1 overflow-hidden">
                {bottomTab === 'build' && (
                  <div className="flex h-full min-h-0 flex-col overflow-y-auto p-2.5 space-y-2">
                    <pre className="whitespace-pre-wrap break-words rounded border border-slate-200 bg-slate-950 p-2.5 font-mono text-[11px] leading-relaxed text-slate-200 dark:border-slate-800">
                      {buildOutput.trim().length > 0
                        ? buildOutput
                        : 'No compiler output yet. Click "Compile" to run external arduino-cli against the active firmware.'}
                    </pre>

                    {diagnostics.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Parsed Diagnostics ({diagnostics.length}) — Click to jump in editor
                        </div>
                        <DiagnosticList
                          diagnostics={diagnostics}
                          onSelect={jumpToDiagnostic}
                        />
                      </div>
                    )}
                  </div>
                )}

                {bottomTab === 'diagnostics' && (
                  <div className="h-full overflow-y-auto p-2.5">
                    {diagnostics.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center gap-1.5 text-xs text-slate-500">
                        <CheckCircle2 className="h-5 w-5 text-emerald-500/70" />
                        <span>No compiler errors or warnings reported.</span>
                      </div>
                    ) : (
                      <DiagnosticList
                        diagnostics={diagnostics}
                        onSelect={jumpToDiagnostic}
                      />
                    )}
                  </div>
                )}

                {bottomTab === 'serial' && (
                  <div className="flex h-full min-h-0 flex-col">
                    <div className="flex items-center justify-between border-b border-slate-200 bg-white/60 px-3 py-1 text-[11px] dark:border-slate-800 dark:bg-slate-950/60">
                      <span className="font-mono text-slate-500">
                        UART0 @ {serialBaudRate} baud
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold ${
                          isSimRunning
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-500'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isSimRunning ? 'animate-pulse bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                        {isSimRunning ? 'SIMULATION LIVE' : 'SIMULATION IDLE'}
                      </span>
                    </div>

                    <pre
                      ref={serialLogRef}
                      className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words bg-slate-950 p-2.5 font-mono text-xs leading-relaxed text-emerald-300"
                    >
                      {serialOutput.length > 0
                        ? serialOutput
                        : 'Serial output will appear here when compiled firmware writes to Serial (e.g. Serial.println("LED ON")).'}
                    </pre>

                    <form
                      onSubmit={handleSendSerialSubmit}
                      className="flex shrink-0 items-center gap-1.5 border-t border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <input
                        type="text"
                        value={serialInput}
                        onChange={(e) => setSerialInput(e.target.value)}
                        placeholder="Send UART RX input to firmware..."
                        aria-label="Serial Monitor input"
                        className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => setAppendNewline((v) => !v)}
                        title="Toggle appending LF newline (\\n) when sending"
                        className={`rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
                          appendNewline
                            ? 'border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                            : 'border-slate-300 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800'
                        }`}
                      >
                        +NL
                      </button>
                      <button
                        type="submit"
                        disabled={serialInput.length === 0}
                        className="inline-flex items-center gap-1 rounded bg-cyan-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-cyan-500 disabled:opacity-45"
                      >
                        <Send className="h-3 w-3" />
                        Send
                      </button>
                    </form>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function DiagnosticList({
  diagnostics,
  onSelect,
}: {
  diagnostics: CompilerDiagnosticUI[];
  onSelect: (diag: CompilerDiagnosticUI) => void;
}) {
  return (
    <ul className="space-y-1">
      {diagnostics.map((diag, idx) => {
        const severityNorm = diag.severity.toLowerCase();
        const isError = severityNorm === 'error' || severityNorm === 'fatal';
        const isWarning = severityNorm === 'warning' || severityNorm === 'warn';
        const locationLabel = [
          diag.file ? getBaseName(diag.file) : null,
          typeof diag.line === 'number' ? `L${diag.line}` : null,
          typeof diag.column === 'number' ? `C${diag.column}` : null,
        ]
          .filter(Boolean)
          .join(':');

        return (
          <li key={`${diag.file ?? 'unknown'}-${diag.line ?? 0}-${diag.column ?? 0}-${idx}`}>
            <button
              type="button"
              onClick={() => onSelect(diag)}
              className="flex w-full items-start gap-2 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-left text-xs transition hover:border-cyan-500/60 hover:bg-cyan-500/5 dark:border-slate-800 dark:bg-slate-950 dark:hover:border-cyan-500/50"
            >
              {isError ? (
                <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
              ) : isWarning ? (
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
              ) : (
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-500" />
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded px-1.5 py-0.2 font-mono text-[10px] font-semibold uppercase ${
                      isError
                        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        : isWarning
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                    }`}
                  >
                    {diag.severity}
                  </span>
                  {locationLabel && (
                    <span className="font-mono text-[11px] text-cyan-700 dark:text-cyan-400">
                      {locationLabel}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 break-words font-mono text-[11px] text-slate-700 dark:text-slate-200">
                  {diag.message}
                </p>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
