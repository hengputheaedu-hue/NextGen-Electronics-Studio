import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Cpu, FileCode2, Layers, Search, Sparkles, X } from 'lucide-react';
import { FIRMWARE_TEMPLATES, type FirmwareTemplate } from './templates';
import { MiniSchematicSvg } from './MiniSchematicSvg';

interface TemplateGalleryModalProps {
  open: boolean;
  lightMode?: boolean;
  onClose: () => void;
  onApplyTemplate: (template: FirmwareTemplate, includeCircuit: boolean) => void;
}

const CATEGORIES = ['All', 'Basics', 'Input', 'PWM & RGB', 'Robotics', 'Sensors'] as const;

export function TemplateGalleryModal({
  open,
  lightMode = false,
  onClose,
  onApplyTemplate,
}: TemplateGalleryModalProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FIRMWARE_TEMPLATES.filter((t) => {
      const catOk = category === 'All' || t.category === category;
      if (!catOk) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.partsSummary.some((p) => p.toLowerCase().includes(q)) ||
        t.recommendedPins.some((p) => p.toLowerCase().includes(q))
      );
    });
  }, [query, category]);

  if (!open) return null;

  const modalContent = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Project & Circuit Templates Gallery"
        onClick={(e) => e.stopPropagation()}
        className="studio-surface flex max-h-[86vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border shadow-2xl"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-700/70">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-600/15 text-cyan-600 dark:text-cyan-400">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">
                Interactive Templates — Code + Circuit Diagram
              </h2>
              <p className="text-[11px] text-slate-500">
                Every template includes verified C++ firmware, realistic 3D hardware layout, and a synchronized 2D circuit schematic.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close templates gallery"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-2.5 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  category === cat
                    ? 'bg-cyan-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-slate-300 bg-transparent px-2.5 py-1 text-xs dark:border-slate-700">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search LED, servo, sensor..."
              className="w-48 bg-transparent text-xs outline-none placeholder:text-slate-400"
            />
          </div>
        </div>

        {/* Responsive Scrollable Template Grid */}
        <div className="flex-1 overflow-y-auto p-5">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              No templates match your search filter.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filtered.map((tpl) => (
                <article
                  key={tpl.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4 transition-all hover:border-cyan-500/60 hover:shadow-md dark:border-slate-700/70 dark:bg-slate-900/60"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">
                            {tpl.category}
                          </span>
                          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {tpl.difficulty}
                          </span>
                        </div>
                        <h3 className="mt-1.5 text-sm font-bold">{tpl.name}</h3>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-300 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:border-slate-700">
                        <Cpu className="h-3 w-3 text-cyan-500" />
                        Uno
                      </span>
                    </div>

                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {tpl.description}
                    </p>

                    {/* Live Vector Circuit Diagram Preview */}
                    <div className="mt-3">
                      <MiniSchematicSvg
                        circuit={tpl.circuit}
                        lightMode={lightMode}
                        className="h-32 w-full"
                      />
                    </div>

                    {/* Included Hardware & Wiring Summary */}
                    <div className="mt-2.5 flex flex-wrap gap-1">
                      {tpl.partsSummary.map((part) => (
                        <span
                          key={part}
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                        >
                          {part}
                        </span>
                      ))}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {tpl.recommendedPins.map((pinHint) => (
                        <span
                          key={pinHint}
                          className="rounded bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] text-cyan-700 dark:text-cyan-300"
                        >
                          {pinHint}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="mt-4 flex items-center gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        onApplyTemplate(tpl, true);
                        onClose();
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-cyan-500"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      Load Code + Circuit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onApplyTemplate(tpl, false);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-200/70 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      title="Only replace firmware code without changing current 3D/2D circuit"
                    >
                      <FileCode2 className="h-3.5 w-3.5" />
                      Code Only
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-2 text-[11px] text-slate-500 dark:border-slate-800">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-cyan-500" />
            All templates are undoable (Ctrl+Z) and ready for live avr8js firmware simulation.
          </span>
          <span className="font-mono">{filtered.length} templates</span>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalContent;
  return createPortal(modalContent, document.body);
}
