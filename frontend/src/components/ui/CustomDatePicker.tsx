import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatDateRu } from '../../utils/format';

interface CustomDatePickerProps {
  value: string; // YYYY-MM-DD or ''
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
}

const MONTHS_RU = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
];
const WEEKDAYS_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function toIso(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export const CustomDatePicker: React.FC<CustomDatePickerProps> = ({
  value,
  onChange,
  placeholder = 'дд.мм.гггг',
  disabled = false,
  compact = false,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const initialDate = value ? new Date(value + 'T00:00:00') : new Date();
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  useEffect(() => {
    if (value) {
      const d = new Date(value + 'T00:00:00');
      if (!Number.isNaN(d.getTime())) {
        setViewYear(d.getFullYear());
        setViewMonth(d.getMonth());
      }
    }
  }, [value]);

  const updatePos = () => {
    if (!btnRef.current) return;
    const rect = btnRef.current.getBoundingClientRect();
    const popW = 264;
    const maxLeft = window.innerWidth - popW - 12;
    const popH = 310;
    const showAbove = window.innerHeight - rect.bottom < popH && rect.top > popH;
    setCoords({
      top: showAbove ? rect.top - popH - 6 : rect.bottom + 6,
      left: Math.max(12, Math.min(rect.left, maxLeft)),
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePos();
    const onOutside = (e: MouseEvent) => {
      if (btnRef.current?.contains(e.target as Node) || popRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    window.addEventListener('resize', updatePos);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
      window.removeEventListener('resize', updatePos);
    };
  }, [open]);

  const firstDay = new Date(viewYear, viewMonth, 1);
  const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const todayIso = toIso(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else setViewMonth((m) => m - 1);
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else setViewMonth((m) => m + 1);
  };

  const cells: (number | null)[] = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={`glass-input rounded-xl flex items-center justify-between gap-2 text-left transition ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm'
        } ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:bg-white/90'} ${className}`}
      >
        <span className={`tabular-nums ${value ? 'text-[#3d3f40]' : 'text-[#919598]'}`}>
          {value ? formatDateRu(value) : placeholder}
        </span>
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 text-[#7B9E8B] shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="18" rx="3" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      </button>

      {open &&
        createPortal(
          <div
            ref={popRef}
            style={{ top: coords.top, left: coords.left, width: 264 }}
            className="fixed z-[210] dropdown-solid rounded-2xl p-3 animate-pop-in"
          >
            {/* Header */}
            <div className="flex items-center justify-between mb-2.5">
              <button
                type="button"
                onClick={prevMonth}
                className="w-7 h-7 rounded-lg hover:bg-[#EAEFEE] flex items-center justify-center text-[#5a5a5a] transition"
              >
                ‹
              </button>
              <span className="text-xs font-semibold text-[#3d3f40]">
                {MONTHS_RU[viewMonth]} {viewYear}
              </span>
              <button
                type="button"
                onClick={nextMonth}
                className="w-7 h-7 rounded-lg hover:bg-[#EAEFEE] flex items-center justify-center text-[#5a5a5a] transition"
              >
                ›
              </button>
            </div>

            {/* Weekdays */}
            <div className="grid grid-cols-7 gap-1 mb-1">
              {WEEKDAYS_RU.map((w) => (
                <div key={w} className="text-center text-[10px] font-semibold text-[#919598] py-1">
                  {w}
                </div>
              ))}
            </div>

            {/* Days grid */}
            <div className="grid grid-cols-7 gap-1">
              {cells.map((day, i) => {
                if (day === null) return <div key={`e-${i}`} />;
                const iso = toIso(viewYear, viewMonth, day);
                const isSelected = iso === value;
                const isToday = iso === todayIso;
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => {
                      onChange(iso);
                      setOpen(false);
                    }}
                    className={`h-8 rounded-lg text-xs tabular-nums transition ${
                      isSelected
                        ? 'bg-[#7B9E8B] text-white font-semibold shadow-sm'
                        : isToday
                        ? 'bg-[#EAEFEE] text-[#425a4d] font-semibold ring-1 ring-[#93B1A2]/50'
                        : 'text-[#5a5a5a] hover:bg-[#EAEFEE]/80'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-[#DFDEE1]">
              <button
                type="button"
                onClick={() => {
                  onChange(todayIso);
                  setOpen(false);
                }}
                className="text-[11px] font-medium text-[#7B9E8B] hover:underline"
              >
                Сегодня
              </button>
              {value && (
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    setOpen(false);
                  }}
                  className="text-[11px] text-[#919598] hover:text-[#b56565]"
                >
                  Очистить
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
