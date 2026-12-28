import React, { useState, useRef, useEffect } from 'react';
import { CloseIcon, PlusIcon } from './Icons';

export interface TagOption {
  id: number;
  label: string;
  sublabel?: string;
}

interface Props {
  options: TagOption[];
  selectedIds: number[];
  onChange: (ids: number[]) => void;
  disabled?: boolean;
  placeholder?: string;
}

export const MultiSelectTags: React.FC<Props> = ({
  options,
  selectedIds,
  onChange,
  disabled = false,
  placeholder = 'Добавить…',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const selected = options.filter((o) => selectedIds.includes(o.id));
  const available = options.filter(
    (o) => !selectedIds.includes(o.id) && o.label.toLowerCase().includes(query.trim().toLowerCase())
  );

  const remove = (id: number) => {
    if (disabled) return;
    onChange(selectedIds.filter((x) => x !== id));
  };

  const add = (id: number) => {
    if (disabled) return;
    onChange([...selectedIds, id]);
    setQuery('');
  };

  return (
    <div className="relative" ref={ref}>
      <div className="flex flex-wrap gap-1.5 min-h-[38px] p-1.5 rounded-xl glass-input">
        {selected.map((tag) => (
          <span
            key={tag.id}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#6F8F7D]/16 border border-[#6F8F7D]/30 text-xs font-medium text-[#36473E]"
          >
            {tag.label}
            {!disabled && (
              <button
                type="button"
                onClick={() => remove(tag.id)}
                className="text-[#577363] hover:text-[#222926]"
                aria-label="Удалить"
              >
                <CloseIcon className="w-3 h-3" />
              </button>
            )}
          </span>
        ))}
        {!disabled && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-[#577363] hover:bg-[#E4ECE7]/70 transition"
          >
            <PlusIcon className="w-3.5 h-3.5" />
            {placeholder}
          </button>
        )}
        {disabled && selected.length === 0 && (
          <span className="text-xs text-[#8A948E] px-1.5 py-1">Не выбрано</span>
        )}
      </div>

      {open && !disabled && (
        <div className="absolute z-[180] mt-1.5 w-full rounded-xl dropdown-solid p-2 max-h-56 flex flex-col animate-pop-in">
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск…"
            className="glass-input w-full rounded-lg px-2.5 py-1.5 text-xs mb-1.5"
          />
          <div className="overflow-y-auto space-y-0.5">
            {available.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => add(opt.id)}
                className="w-full text-left px-2.5 py-1.5 text-xs rounded-lg hover:bg-[#E4ECE7]/70 text-[#222926]"
              >
                <div>{opt.label}</div>
                {opt.sublabel && <div className="text-[11px] text-[#6B7670]">{opt.sublabel}</div>}
              </button>
            ))}
            {available.length === 0 && (
              <div className="px-2.5 py-2 text-xs text-[#8A948E]">Нет доступных вариантов</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
