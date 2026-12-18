import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import { useStudioStore } from '../stores/useStudioStore';

export function ToastStack() {
  const { toasts, dismissToast } = useStudioStore();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-9 z-50 flex w-80 flex-col gap-2"
    >
      {toasts.map((toast) => {
        const style =
          toast.level === 'success'
            ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100'
            : toast.level === 'error'
              ? 'border-rose-500/50 bg-rose-950/92 text-rose-100'
              : toast.level === 'warning'
                ? 'border-amber-500/40 bg-amber-950/90 text-amber-100'
                : 'border-cyan-500/40 bg-slate-900/92 text-slate-100';

        const Icon =
          toast.level === 'success'
            ? CheckCircle2
            : toast.level === 'error'
              ? AlertCircle
              : toast.level === 'warning'
                ? TriangleAlert
                : Info;

        return (
          <div
            key={toast.id}
            className={`animate-toast-in pointer-events-auto flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs shadow-xl backdrop-blur-md ${style}`}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold leading-tight">{toast.title}</div>
              {toast.detail && (
                <div className="mt-0.5 truncate text-[11px] opacity-80">{toast.detail}</div>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 opacity-70 hover:bg-white/10 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
