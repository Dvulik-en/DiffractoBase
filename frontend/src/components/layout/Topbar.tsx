import React, { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { notificationsApi } from '../../api/endpoints';
import { BellIcon, LogoutIcon, SearchIcon } from '../ui/Icons';
import { useAuth } from '../../context/AuthContext';
import { formatDateTimeRu, getRoleLabel } from '../../utils/format';
import type { NavTab } from './Sidebar';

interface TopbarProps {
  globalSearch: string;
  onGlobalSearchChange: (v: string) => void;
  onNavigate?: (tab: NavTab) => void;
}

export const Topbar: React.FC<TopbarProps> = ({ globalSearch, onGlobalSearchChange, onNavigate }) => {
  const { user, logout } = useAuth();
  const [notifOpen, setNotifOpen] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);

  const { data: notifications = [] } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => notificationsApi.list(),
    refetchInterval: 60_000,
    enabled: !!user,
  });

  useEffect(() => {
    if (!notifOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) setNotifOpen(false);
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [notifOpen]);

  return (
    <header className="glass-panel rounded-2xl h-16 px-5 flex items-center justify-between gap-4 shrink-0 relative z-30">
      <div className="flex items-center gap-3 min-w-[210px]">
        <img
          src="/assets/logo-icon.svg"
          alt="DiffractoBase"
          className="w-9 h-9 rounded-xl object-contain shadow-sm bg-white/85 p-1 border border-[#DFDEE1] animate-float-soft"
        />
        <div>
          <div className="font-semibold text-[15px] tracking-tight text-[#3d3f40] leading-tight">
            DiffractoBase
          </div>
          <div className="text-[11px] text-[#7d8184] leading-tight">Учёт дифрактометров</div>
        </div>
      </div>

      <div className="flex-1 max-w-md relative">
        <SearchIcon className="w-4 h-4 text-[#7d8184] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={globalSearch}
          onChange={(e) => onGlobalSearchChange(e.target.value)}
          placeholder="Поиск по серийному номеру, ордеру, контрагенту…"
          className="glass-input w-full rounded-xl pl-10 pr-4 py-2 text-sm text-[#3d3f40] placeholder:text-[#919598]"
        />
      </div>

      <div className="flex items-center gap-3">
        {/* Interactive Notification Center */}
        <div className="relative" ref={popRef}>
          <button
            type="button"
            title="Уведомления"
            onClick={() => setNotifOpen((v) => !v)}
            className="relative w-9 h-9 rounded-xl glass-input flex items-center justify-center text-[#5e7e6d] hover:bg-white transition"
          >
            <BellIcon className="w-4 h-4" />
            {notifications.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#b56565] text-white text-[10px] font-bold flex items-center justify-center animate-badge-pulse">
                {notifications.length}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 dropdown-solid rounded-2xl p-3 animate-pop-in z-[200]">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#DFDEE1]">
                <span className="text-xs font-semibold text-[#3d3f40]">Центр уведомлений</span>
                <span className="text-[10px] text-[#7d8184]">{notifications.length} актив.</span>
              </div>

              {notifications.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#919598]">
                  Всё спокойно — новых оповещений нет.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-72 overflow-y-auto">
                  {notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        onNavigate?.(n.targetTab);
                        setNotifOpen(false);
                      }}
                      className={`w-full text-left p-2.5 rounded-xl border transition hover:brightness-95 ${
                        n.severity === 'error'
                          ? 'bg-[#fff5f5]/90 border-[#b56565]/30'
                          : 'bg-[#fdfbf5]/90 border-[#b89352]/30'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#3d3f40]">{n.title}</div>
                      <div className="text-[11px] text-[#7d8184] mt-0.5">{n.message}</div>
                      <div className="text-[10px] text-[#919598] mt-1">{formatDateTimeRu(n.timestampUtc)}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {user && (
          <div className="flex items-center gap-2.5 pl-2 border-l border-[#DFDEE1]">
            <div className="w-8 h-8 rounded-full bg-[#EAEFEE] text-[#5e7e6d] font-semibold text-xs flex items-center justify-center border border-[#A3BBB5]/50">
              {user.fullName.slice(0, 1).toUpperCase()}
            </div>
            <div className="text-right hidden sm:block">
              <div className="text-xs font-semibold text-[#3d3f40] leading-tight">{user.fullName}</div>
              <div className="text-[11px] text-[#7B9E8B] leading-tight">{getRoleLabel(user.role)}</div>
            </div>
            <button
              type="button"
              onClick={logout}
              title="Выйти"
              className="ml-1 w-8 h-8 rounded-xl text-[#7d8184] hover:text-[#7A3535] hover:bg-[#B56565]/10 flex items-center justify-center transition"
            >
              <LogoutIcon className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
