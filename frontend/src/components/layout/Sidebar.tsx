import React from 'react';
import {
  AccessoryIcon,
  AuditIcon,
  DeviceIcon,
  DictIcon,
  SettingsIcon,
  TrashIcon,
  UsersIcon,
} from '../ui/Icons';
import { useAuth } from '../../context/AuthContext';

export type NavTab =
  | 'devices'
  | 'accessories'
  | 'dictionaries'
  | 'users'
  | 'audit'
  | 'trash'
  | 'settings';

interface SidebarProps {
  active: NavTab;
  onSelect: (tab: NavTab) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ active, onSelect }) => {
  const { isAdmin } = useAuth();

  const topItems: { id: NavTab; label: string; icon: React.ReactNode; adminOnly?: boolean }[] = [
    { id: 'devices', label: 'Приборы', icon: <DeviceIcon className="w-4 h-4" /> },
    { id: 'accessories', label: 'Аксессуары', icon: <AccessoryIcon className="w-4 h-4" /> },
    { id: 'dictionaries', label: 'Справочники', icon: <DictIcon className="w-4 h-4" /> },
    { id: 'users', label: 'Пользователи', icon: <UsersIcon className="w-4 h-4" />, adminOnly: true },
    { id: 'audit', label: 'Аудит', icon: <AuditIcon className="w-4 h-4" />, adminOnly: true },
  ];

  const bottomItems: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    { id: 'trash', label: 'Корзина', icon: <TrashIcon className="w-4 h-4" /> },
    { id: 'settings', label: 'Настройки', icon: <SettingsIcon className="w-4 h-4" /> },
  ];

  const renderBtn = (item: { id: NavTab; label: string; icon: React.ReactNode }) => {
    const isActive = active === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelect(item.id)}
        className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium nav-item-animated ${
          isActive
            ? 'bg-[#7B9E8B] text-white nav-item-active'
            : 'text-[#5a5a5a] hover:bg-[#EAEFEE]/85 hover:text-[#3d3f40]'
        }`}
      >
        {item.icon}
        <span>{item.label}</span>
      </button>
    );
  };

  return (
    <aside className="glass-panel rounded-2xl w-56 shrink-0 p-3 flex flex-col justify-between gap-4">
      <nav className="space-y-1">
        {topItems.filter((i) => !i.adminOnly || isAdmin).map(renderBtn)}
      </nav>
      <div className="pt-3 border-t border-[#6F8F7D]/18 space-y-1">
        {bottomItems.map(renderBtn)}
      </div>
    </aside>
  );
};
