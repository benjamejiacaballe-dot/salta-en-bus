import {
  Bus,
  MapTrifold,
  NavigationArrow,
  UploadSimple,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import type { MobileView } from '../types/transit';

export interface MobileBottomNavProps {
  activeView: MobileView;
  onChangeView: (view: MobileView) => void;
}

const MOBILE_NAV_ITEMS: {
  id: MobileView;
  label: string;
  Icon: PhosphorIcon;
}[] = [
  { id: 'plan', label: 'Viaje', Icon: NavigationArrow },
  { id: 'map', label: 'Mapa', Icon: MapTrifold },
  { id: 'lines', label: 'Líneas', Icon: Bus },
  { id: 'import', label: 'Datos', Icon: UploadSimple },
];

export function MobileBottomNav({ activeView, onChangeView }: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Navegación principal"
      className="md:hidden shrink-0 bg-[#000000] border-t border-[#262626] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-4 h-[68px]">
        {MOBILE_NAV_ITEMS.map(({ id, label, Icon }) => {
          const isActive = activeView === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChangeView(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`salta-press relative min-h-[56px] min-w-[48px] w-full h-full px-1 flex flex-col items-center justify-center gap-1 text-[12px] font-semibold leading-none whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'text-[#ffbeb9]'
                  : 'text-[#c8d0cd] hover:text-[#ffffff] hover:bg-[#0a0a0a]'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 -translate-x-1/2 h-[2px] w-8 rounded-b-full bg-[#ffbeb9]"
                />
              )}
              <span
                className={`inline-flex items-center justify-center w-14 h-8 rounded-full motion-safe:transition-colors motion-safe:duration-150 ${
                  isActive ? 'bg-[#220807] text-[#ffbeb9]' : 'bg-transparent text-current'
                }`}
              >
                <Icon
                  size={20}
                  weight={isActive ? 'bold' : 'regular'}
                  className="w-5 h-5 shrink-0"
                  aria-hidden="true"
                />
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
