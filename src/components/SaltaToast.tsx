import { ArrowCounterClockwise, CheckCircle, X } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import type { ToastState } from '../types/transit';

export interface SaltaToastProps {
  toast: ToastState | null;
  onDismiss: () => void;
}

const AUTO_DISMISS_MS = 6500;

export function SaltaToast({ toast, onDismiss }: SaltaToastProps) {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!toast || paused) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [toast, paused, onDismiss]);

  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="salta-toast-enter fixed bottom-[80px] left-1/2 -translate-x-1/2 md:bottom-[64px] md:left-auto md:right-6 md:translate-x-0 z-[1400] max-w-[calc(100vw-24px)] w-max min-w-[260px] rounded-[14px] bg-[#0a0a0a] border border-[#5e5e5e] shadow-[0_14px_38px_rgba(0,0,0,0.9)] px-3.5 py-2 flex items-center gap-2.5 text-[#ffffff]"
    >
      <CheckCircle
        size={20}
        weight="bold"
        className="text-[#7be6cd] shrink-0"
        aria-hidden="true"
      />
      <span className="text-[14px] font-medium leading-snug text-[#ffffff] min-w-0 truncate max-w-[220px] sm:max-w-[340px]">
        {toast.message}
      </span>

      {toast.onUndo && (
        <button
          type="button"
          onClick={() => {
            setPaused(false);
            toast.onUndo?.();
            onDismiss();
          }}
          className="salta-press min-h-[48px] min-w-[48px] px-3 rounded-[10px] inline-flex items-center gap-1.5 text-[14px] font-bold text-[#ffbeb9] bg-[#220807] hover:bg-[#330d0b] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowCounterClockwise size={16} weight="bold" aria-hidden="true" />
          <span>{toast.undoLabel ?? 'Deshacer'}</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          setPaused(false);
          onDismiss();
        }}
        aria-label="Cerrar notificación"
        className="salta-press min-h-[48px] min-w-[48px] -mr-1.5 rounded-[10px] inline-flex items-center justify-center text-[#c8d0cd] hover:text-[#ffffff] hover:bg-[#161616] shrink-0 cursor-pointer"
      >
        <X size={18} weight="bold" aria-hidden="true" />
      </button>
    </div>
  );
}
