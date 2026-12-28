import React, { useMemo, useState, useRef, useEffect } from 'react';
import { PlusIcon } from './Icons';

export interface ComboboxOption {
  value: number;
  label: string;
  sublabel?: string;
}

interface ComboboxProps {
  options: ComboboxOption[];
  value: number | null;
  onChange: (value: number | null) => void;
  placeholder?: string;
  disabled?: boolean;
  allowClear?: boolean;
  onCreateNew?: (name: string) => Promise<void>;
  createLabel?: string;
}

export const Combobox: React.FC<ComboboxProps> = ({
  options,
  value,
  onChange,
  placeholder = 'Выберите…',
  disabled = false,
  allowClear = true,
  onCreateNew,
  createLabel = 'Добавить',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) => o.label.toLowerCase().includes(q) || (o.sublabel && o.sublabel.toLowerCase().includes(q))
    );
  }, [options, query]);

  const exactMatch = options.some((o) => o.label.trim().toLowerCase() === query.trim().toLowerCase());

  const handleCreate = async () => {
    if (!onCreateNew || !query.trim()) return;
    setCreating(true);
    try {
      await onCreateNew(query.trim());
      setQuery('');
      setOpen(false);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((v) => !v)}
        className="glass-input w-full rounded-xl px-3 py-2 text-left text-sm flex items-center justify-between gap-2"
      >
        <span className={selected ? 'text-[#222926] truncate' : 'text-[#8A948E] truncate'}>
          {selected ? selected.label : placeholder}
        </span>
        <span className="text-[#6B7670] text-xs">▾</span>
      </button>

      {open && !disabled && (
        <div className="absolute z-[180] mt-1.5 w-full rounded-xl dropdown-solid p-2 max-h-64 flex flex-col animate-pop-in">
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск…"
            className="glass-input w-full rounded-lg px-2.5 py-1.5 text-xs mb-1.5"
          />
          <div className="overflow-y-auto flex-1 space-y-0.5">
            {allowClear && value !== null && (
              <button
                type="button"
                onClick={() => {
                  onChange(null);
                  setOpen(false);
                  setQuery('');
                }}
                className="w-full text-left px-2.5 py-1.5 text-xs rounded-lg text-[#6B7670] hover:bg-[#E4ECE7]/60"
              >
                — Не выбрано —
              </button>
            )}
            {filtered.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                  setQuery('');
                }}
                className={`w-full text-left px-2.5 py-1.5 text-xs rounded-lg transition ${
                  opt.value === value
                    ? 'bg-[#6F8F7D]/20 text-[#2E3F36] font-medium'
                    : 'text-[#222926] hover:bg-[#E4ECE7]/60'
                }`}
              >
                <div>{opt.label}</div>
                {opt.sublabel && <div className="text-[11px] text-[#6B7670]">{opt.sublabel}</div>}
              </button>
            ))}
            {filtered.length === 0 && (
              <div className="px-2.5 py-2 text-xs text-[#8A948E]">Ничего не найдено</div>
            )}
          </div>
          {onCreateNew && query.trim() && !exactMatch && (
            <button
              type="button"
              disabled={creating}
              onClick={handleCreate}
              className="mt-1.5 w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[#6F8F7D] text-white hover:bg-[#577363] transition disabled:opacity-60"
            >
              <PlusIcon className="w-3.5 h-3.5" />
              {createLabel}: «{query.trim()}»
            </button>
          )}
        </div>
      )}
    </div>
  );
};
