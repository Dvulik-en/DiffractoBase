import React, { useMemo, useRef, useState } from 'react';

interface SuggestInputProps {
  value: string;
  onChange: (value: string) => void;
  suggestions: string[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Plain manual text input with a solid opaque dropdown of previously used active values.
 * Users can freely type any new value or click a remembered suggestion to reuse it.
 */
export const SuggestInput: React.FC<SuggestInputProps> = ({
  value,
  onChange,
  suggestions,
  placeholder,
  disabled = false,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const blurTimer = useRef<number | null>(null);

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase();
    const unique = Array.from(new Set(suggestions.filter(Boolean)));
    if (!q) return unique.slice(0, 12);
    return unique
      .filter((s) => s.toLowerCase().includes(q) && s.toLowerCase() !== q)
      .slice(0, 12);
  }, [suggestions, value]);

  return (
    <div className="relative">
      <input
        type="text"
        disabled={disabled}
        value={value}
        placeholder={placeholder}
        onFocus={() => {
          if (blurTimer.current) window.clearTimeout(blurTimer.current);
          setOpen(true);
        }}
        onBlur={() => {
          blurTimer.current = window.setTimeout(() => setOpen(false), 140);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        className={`glass-input w-full rounded-xl px-3 py-2 text-sm ${className}`}
      />

      {open && !disabled && filtered.length > 0 && (
        <div className="absolute z-[190] mt-1.5 w-full rounded-xl dropdown-solid p-1.5 max-h-48 overflow-y-auto animate-pop-in">
          {filtered.map((item) => (
            <button
              key={item}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(item);
                setOpen(false);
              }}
              className="w-full text-left px-3 py-1.5 rounded-lg text-xs text-[#3d3f40] hover:bg-[#EAEFEE] transition"
            >
              {item}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
