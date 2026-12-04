import React from 'react';
import { Upload } from 'lucide-react';

export type ActiveView = 'upload' | 'notes' | 'practice';

interface TopBarProps {
  activeView: ActiveView;
  hasDocument: boolean;
  onSelectView: (view: ActiveView) => void;
  onRequestUpload: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  hasDocument,
  onSelectView,
  onRequestUpload,
}) => {
  const navItems: Array<{ id: ActiveView; label: string }> = [
    { id: 'upload', label: 'Documents' },
    { id: 'notes', label: 'Study Notes' },
    { id: 'practice', label: 'Practice Exam' },
  ];

  return (
    <header className="sticky top-0 z-30 bg-[#F8FAFC]/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => onSelectView('upload')}
          className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-[#C5192D] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7] rounded-sm"
        >
          AJE Scholar
        </button>

        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7] rounded-sm ${
                  isActive
                    ? 'text-slate-950 font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[1px] h-0.5 bg-[#C5192D]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onRequestUpload}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#C5192D] hover:bg-[#A61324] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#C5192D]"
          >
            <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{hasDocument ? 'New PDF' : 'Upload PDF'}</span>
          </button>
        </div>
      </div>

      {/* Mobile secondary single-row nav */}
      <div className="md:hidden border-t border-slate-200 px-4 py-2 flex items-center gap-4 overflow-x-auto">
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`text-xs font-medium py-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'text-[#C5192D] font-semibold border-b-2 border-[#C5192D]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </header>
  );
};
