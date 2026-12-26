import {
  CaretDown,
  CaretUp,
  ListBullets,
  X,
} from '@phosphor-icons/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

export type SheetSnapPoint = 'collapsed' | 'half' | 'expanded';

export interface SaltaBottomSheetProps {
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  children: ReactNode;
  onOpenFullDetails?: () => void;
  fullDetailsLabel?: string;
  initialSnap?: SheetSnapPoint;
  resetKey?: string;
  onSnapChange?: (snap: SheetSnapPoint) => void;
}

const SNAP_HEIGHT_CLASS: Record<SheetSnapPoint, string> = {
  collapsed: 'max-h-[88px]',
  half: 'max-h-[46%]',
  expanded: 'max-h-[76%]',
};

export function SaltaBottomSheet({
  title,
  subtitle,
  badge,
  children,
  onOpenFullDetails,
  fullDetailsLabel = 'Ver pasos',
  initialSnap = 'collapsed',
  resetKey,
  onSnapChange,
}: SaltaBottomSheetProps) {
  const [snap, setSnap] = useState<SheetSnapPoint>(initialSnap);
  const [dismissed, setDismissed] = useState(false);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const touchStartY = useRef<number | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const toggleBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setSnap(initialSnap);
    setDismissed(false);
  }, [resetKey, initialSnap]);

  useEffect(() => {
    onSnapChange?.(dismissed ? 'collapsed' : snap);
  }, [snap, dismissed, onSnapChange]);

  useEffect(() => {
    if (dismissed || snap === 'collapsed') return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setSnap('collapsed');
        window.requestAnimationFrame(() => {
          toggleBtnRef.current?.focus();
        });
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dismissed, snap]);

  function handleCycleExpand() {
    setSnap((prev) => {
      if (prev === 'collapsed') return 'half';
      if (prev === 'half') return 'expanded';
      return 'collapsed';
    });
  }

  function handlePointerDown(clientY: number) {
    touchStartY.current = clientY;
    setDragOffset(0);
    setIsDragging(true);
  }

  function handlePointerMove(clientY: number) {
    if (touchStartY.current === null) return;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;
    const raw = clientY - touchStartY.current;
    const clamped = Math.max(-120, Math.min(140, raw));
    setDragOffset(clamped);
  }

  function handlePointerEnd(clientY: number) {
    setIsDragging(false);
    setDragOffset(0);
    if (touchStartY.current === null) return;
    const delta = touchStartY.current - clientY;
    touchStartY.current = null;
    if (Math.abs(delta) < 36) return;
    if (delta > 0) {
      setSnap((prev) => (prev === 'collapsed' ? 'half' : 'expanded'));
    } else {
      setSnap((prev) => (prev === 'expanded' ? 'half' : 'collapsed'));
    }
  }

  function handlePointerCancel() {
    touchStartY.current = null;
    setIsDragging(false);
    setDragOffset(0);
  }

  if (dismissed) {
    return (
      <div className="md:hidden absolute bottom-3 left-3 z-[1050]">
        <button
          type="button"
          onClick={() => {
            setDismissed(false);
            setSnap('collapsed');
          }}
          className="salta-glass salta-press min-h-[48px] min-w-[48px] px-4 rounded-full border border-[#5e5e5e] text-[#ffffff] text-[14px] font-semibold inline-flex items-center gap-2 shadow-[0_8px_24px_rgba(0,0,0,0.85)] cursor-pointer"
        >
          <CaretUp size={18} weight="bold" aria-hidden="true" />
          <span>Resumen</span>
        </button>
      </div>
    );
  }

  const isOpen = snap !== 'collapsed';

  return (
    <div
      ref={sheetRef}
      role="region"
      aria-label="Resumen del recorrido en mapa"
      style={
        dragOffset !== 0
          ? { transform: `translate3d(0, ${dragOffset}px, 0)` }
          : undefined
      }
      className={`md:hidden ${isOpen ? 'bg-[#000000]' : 'salta-glass'} ${isDragging ? '' : 'salta-sheet-transition '}absolute inset-x-0 bottom-0 z-[1050] border-t border-[#5e5e5e] rounded-t-[20px] shadow-[0_-12px_36px_rgba(0,0,0,0.88)] flex flex-col overflow-hidden ${SNAP_HEIGHT_CLASS[snap]}`}
    >
      {/* Drag handle zone with optional touch swipe (1-tap buttons always provided per WCAG 2.5.1/2.5.7) */}
      <div
        className="shrink-0 px-3 pt-1.5 pb-1 flex flex-col gap-1"
        onTouchStart={(e) => {
          if (e.touches[0]) handlePointerDown(e.touches[0].clientY);
        }}
        onTouchMove={(e) => {
          if (e.touches[0]) handlePointerMove(e.touches[0].clientY);
        }}
        onTouchEnd={(e) => {
          if (e.changedTouches[0]) handlePointerEnd(e.changedTouches[0].clientY);
          else handlePointerCancel();
        }}
        onTouchCancel={handlePointerCancel}
      >
        <div className="flex justify-center" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-[#666666]" />
        </div>

        <div className="flex items-center gap-2 min-w-0">
          <button
            ref={toggleBtnRef}
            type="button"
            onClick={handleCycleExpand}
            aria-expanded={isOpen}
            aria-label={
              snap === 'collapsed'
                ? 'Expandir resumen del viaje'
                : snap === 'half'
                  ? 'Ampliar detalle del viaje'
                  : 'Contraer resumen del viaje'
            }
            className="flex-1 min-w-0 min-h-[48px] px-1.5 rounded-[12px] flex items-center gap-2.5 text-left cursor-pointer"
          >
            {badge && <span className="shrink-0">{badge}</span>}
            <span className="min-w-0 flex-1">
              <span className="block font-display font-bold text-[15px] leading-tight text-[#ffffff] truncate">
                {title}
              </span>
              {subtitle && (
                <span className="block text-[12px] font-medium text-[#c8d0cd] font-tabular truncate mt-0.5">
                  {subtitle}
                </span>
              )}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setSnap((prev) => (prev === 'collapsed' ? 'half' : prev === 'half' ? 'expanded' : 'half'))
            }
            aria-label={snap === 'expanded' ? 'Reducir panel' : 'Expandir panel'}
            className="salta-press min-h-[48px] min-w-[48px] rounded-[12px] inline-flex items-center justify-center text-[#ffffff] bg-[#121212] border border-[#5e5e5e] shrink-0 cursor-pointer"
          >
            {snap === 'expanded' ? (
              <CaretDown size={20} weight="bold" aria-hidden="true" />
            ) : (
              <CaretUp size={20} weight="bold" aria-hidden="true" />
            )}
          </button>

          {isOpen ? (
            <button
              type="button"
              onClick={() => setSnap('collapsed')}
              aria-label="Contraer panel"
              className="salta-press min-h-[48px] min-w-[48px] rounded-[12px] inline-flex items-center justify-center text-[#c8d0cd] bg-[#0a0a0a] border border-[#5e5e5e] shrink-0 cursor-pointer"
            >
              <X size={20} weight="bold" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label="Ocultar resumen"
              className="salta-press min-h-[48px] min-w-[48px] rounded-[12px] inline-flex items-center justify-center text-[#c8d0cd] bg-[#0a0a0a] border border-[#5e5e5e] shrink-0 cursor-pointer"
            >
              <X size={18} weight="bold" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {isOpen && (
        <div className="flex-1 min-h-0 overflow-y-auto panel-scroll px-4 pb-4 pt-2 border-t border-[#262626] space-y-3">
          {children}
          {onOpenFullDetails && (
            <button
              type="button"
              onClick={onOpenFullDetails}
              className="salta-press w-full min-h-[48px] px-4 rounded-[12px] bg-[#ffffff] text-[#000000] font-bold text-[14px] inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <ListBullets size={18} weight="bold" aria-hidden="true" />
              <span>{fullDetailsLabel}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
