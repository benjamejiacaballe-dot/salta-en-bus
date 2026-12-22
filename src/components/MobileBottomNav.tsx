import { Bus, Map as MapIcon, Navigation, Upload } from 'lucide-react';
import type { ComponentType } from 'react';
import type { MobileView } from '../types/transit';

export interface MobileBottomNavProps {
  activeView: MobileView;
  onChangeView: (view: MobileView) => void;
}

const MOBILE_NAV_ITEMS: {
  id: MobileView;
  label: string;
  Icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}[] = [
  { id: 'plan', label: 'Viaje', Icon: Navigation },
  { id: 'map', label: 'Mapa', Icon: MapIcon },
  { id: 'lines', label: 'Líneas', Icon: Bus },
  { id: 'import', label: 'Datos', Icon: Upload },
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
              className={`min-h-[56px] min-w-[48px] w-full h-full px-1 flex flex-col items-center justify-center gap-1 text-[12px] font-semibold leading-none whitespace-nowrap transition-colors cursor-pointer ${
                isActive
                  ? 'text-[#ff9b95]'
                  : 'text-[#b5bdba] hover:text-[#ffffff] hover:bg-[#0d0d0d]'
              }`}
            >
              <span
                className={`inline-flex items-center justify-center w-14 h-8 rounded-full transition-colors ${
                  isActive ? 'bg-[#220807] text-[#ff9b95]' : 'bg-transparent text-current'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" aria-hidden={true} />
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
