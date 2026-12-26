import {
  Bus,
  NavigationArrow,
  UploadSimple,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import type { WorkspaceTab } from '../types/transit';

export interface AppHeaderProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  totalBranches: number;
  customBranchesCount: number;
}

const NAV_ITEMS: {
  id: WorkspaceTab;
  label: string;
  Icon: PhosphorIcon;
}[] = [
  { id: 'plan', label: '¿Cómo ir?', Icon: NavigationArrow },
  { id: 'lines', label: 'Líneas SAETA', Icon: Bus },
  { id: 'import', label: 'Cargar datos', Icon: UploadSimple },
];

export function AppHeader({
  activeTab,
  onTabChange,
  totalBranches,
  customBranchesCount,
}: AppHeaderProps) {
  const officialLabel =
    totalBranches === 1 ? 'línea oficial' : 'líneas oficiales';
  const customLabel =
    customBranchesCount > 0
      ? `+${customBranchesCount} ${customBranchesCount === 1 ? 'propio' : 'propios'}`
      : null;

  return (
    <header className="h-16 bg-[#000000] border-b border-[#262626] px-4 lg:px-6 flex items-center justify-between gap-4 shrink-0">
      <a href="#contenido-principal" className="salta-skip-link">
        Saltar al contenido
      </a>
      <div className="flex items-center gap-2.5 lg:gap-3 min-w-0 shrink-0">
        <span
          className="w-9 h-9 rounded-[10px] bg-[#c42b23] inline-flex items-center justify-center shrink-0"
          aria-hidden="true"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            focusable="false"
          >
            <rect x="4" y="3" width="16" height="15" rx="3.5" fill="#ffffff" />
            <rect x="6.5" y="6" width="11" height="5.5" rx="1.2" fill="#c42b23" />
            <rect x="9" y="4.2" width="6" height="1" rx="0.5" fill="#c42b23" />
            <circle cx="8.25" cy="14.75" r="1.35" fill="#c42b23" />
            <circle cx="15.75" cy="14.75" r="1.35" fill="#c42b23" />
            <rect x="6" y="18" width="3" height="2.5" rx="1" fill="#ffffff" />
            <rect x="15" y="18" width="3" height="2.5" rx="1" fill="#ffffff" />
          </svg>
        </span>

        <h1 className="font-display font-extrabold text-[21px] lg:text-[24px] tracking-[-0.025em] leading-none text-[#ffffff] whitespace-nowrap">
          Salta en Bus
        </h1>
      </div>

      <nav
        aria-label="Secciones principales"
        className="hidden md:flex items-center gap-2 shrink-0"
      >
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`salta-press min-h-[48px] min-w-[48px] px-3.5 lg:px-4 rounded-[12px] inline-flex items-center gap-1.5 lg:gap-2 text-[14px] lg:text-[15px] font-semibold whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-[#ffffff] text-[#000000]'
                  : 'text-[#c8d0cd] hover:bg-[#121212] hover:text-[#ffffff]'
              }`}
            >
              <Icon
                size={18}
                weight={isActive ? 'bold' : 'regular'}
                className="w-[18px] h-[18px] shrink-0"
                aria-hidden="true"
              />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      <div
        className="hidden lg:inline-flex items-center gap-1.5 text-[12px] leading-[1.2] font-tabular text-[#c8d0cd] bg-[#121212] border border-[#262626] px-3.5 py-1.5 rounded-full whitespace-nowrap shrink-0"
        aria-label={
          customLabel
            ? `${totalBranches} ${officialLabel}, ${customBranchesCount} ${customBranchesCount === 1 ? 'propio' : 'propios'}`
            : `${totalBranches} ${officialLabel}`
        }
      >
        <span className="font-medium text-[#ffffff]">
          {totalBranches} {officialLabel}
        </span>
        {customLabel && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-[#7be6cd]">{customLabel}</span>
          </>
        )}
      </div>
    </header>
  );
}
