import type { CapabilityStatus } from '@nextgen/component-schema';

const STATUS_META: Record<
  CapabilityStatus,
  { label: string; classes: string; title: string }
> = {
  SIMULATABLE: {
    label: 'Simulatable',
    classes:
      'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    title: 'Backed by real compiled firmware execution and verified peripheral simulation.',
  },
  PARTIALLY_SIMULATABLE: {
    label: 'Partial Sim',
    classes: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    title: 'Core pins/peripherals simulated; advanced hardware features documented as limited.',
  },
  VISUAL_ONLY: {
    label: 'Visual Only',
    classes: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
    title: '3D placement and visual reference only — does not claim compiled firmware execution.',
  },
  UNSUPPORTED: {
    label: 'Unsupported',
    classes: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
    title: 'Catalog reference only; not currently supported by any active simulation adapter.',
  },
};

export function CapabilityBadge({ status }: { status: CapabilityStatus }) {
  const meta = STATUS_META[status];
  return (
    <span
      title={meta.title}
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${meta.classes}`}
    >
      {meta.label}
    </span>
  );
}
