import { Download } from 'lucide-react';
import type { ActiveView } from '../types/studio';

interface TopBarProps {
  activeView: ActiveView;
  onChangeView: (view: ActiveView) => void;
  onExport: () => void;
  galleryCount: number;
}

export function TopBar({ activeView, onChangeView, onExport, galleryCount }: TopBarProps) {
  const navItems: Array<{ id: ActiveView; label: string }> = [
    { id: 'studio', label: 'Studio' },
    { id: 'gallery', label: galleryCount > 0 ? `Gallery (${galleryCount})` : 'Gallery' },
    { id: 'ai', label: 'AI Look' },
  ];

  return (
    <header className="h-14 shrink-0 border-b border-white/[0.08] bg-[#0B0C0E]/95 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8 z-30">
      {/* Zone 1: Single-line brand wordmark */}
      <button
        type="button"
        onClick={() => onChangeView('studio')}
        className="font-display text-base sm:text-lg font-semibold tracking-tight text-[#F5F6F8] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        Lumina Studio
      </button>

      {/* Zone 2: Clean single-line navigation links */}
      <nav className="flex items-center gap-4 sm:gap-7" aria-label="Primary navigation">
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeView(item.id)}
              className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] flex items-center ${
                isActive ? 'text-white' : 'text-[#98A0AD] hover:text-[#F5F6F8]'
              }`}
            >
              {item.label}
              {isActive && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#F43F5E] rounded-full" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single primary action */}
      <button
        type="button"
        onClick={onExport}
        className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-lg bg-[#F43F5E] hover:bg-[#E11D48] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span className="hidden sm:inline">Download</span>
      </button>
    </header>
  );
}
