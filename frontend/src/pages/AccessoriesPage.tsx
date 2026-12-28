import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { accessoriesApi } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../utils/format';
import { CloseIcon, PlusIcon, SearchIcon, TrashIcon } from '../components/ui/Icons';
import { GoniometerAnimation } from '../components/GoniometerAnimation';
import type { Accessory } from '../types';

export const AccessoriesPage: React.FC = () => {
  const { canEdit } = useAuth();
  const { showToast } = useToast();
  const qc = useQueryClient();

  const [search, setSearch] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [selected, setSelected] = useState<Accessory | null>(null);
  const [creating, setCreating] = useState(false);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['accessories', search, includeInactive],
    queryFn: () => accessoriesApi.list({ search: search || undefined, includeInactive }),
  });

  const openEdit = (a: Accessory) => {
    setCreating(false);
    setSelected(a);
    setCode(a.code);
    setName(a.name);
    setCategory(a.category ?? '');
    setDescription(a.description ?? '');
    setIsActive(a.isActive);
  };

  const openCreate = () => {
    setSelected(null);
    setCreating(true);
    setCode('');
    setName('');
    setCategory('');
    setDescription('');
    setIsActive(true);
  };

  const handleSave = async () => {
    if (!code.trim() || !name.trim()) {
      showToast('Заполните код и название.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        code: code.trim(),
        name: name.trim(),
        category: category.trim() || null,
        description: description.trim() || null,
        isActive,
      };
      const res = creating
        ? await accessoriesApi.create(payload)
        : await accessoriesApi.update(selected!.id, { ...payload, version: selected!.version });
      showToast('Аксессуар сохранён.', 'success');
      qc.invalidateQueries({ queryKey: ['accessories'] });
      openEdit(res);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selected || !confirm('Переместить аксессуар в корзину?')) return;
    try {
      await accessoriesApi.softDelete(selected.id);
      showToast('Аксессуар перемещён в корзину.', 'success');
      qc.invalidateQueries({ queryKey: ['accessories'] });
      setSelected(null);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  return (
    <div className="flex-1 flex gap-4 min-w-0 min-h-0">
      <div className="flex-1 flex flex-col gap-4 min-w-0 min-h-0">
        <div className="glass-panel rounded-2xl p-3 flex items-center gap-3 animate-fade-up">
          <div className="relative flex-1 max-w-sm">
            <SearchIcon className="w-4 h-4 text-[#7d8184] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск аксессуаров…"
              className="glass-input w-full rounded-xl pl-9 pr-3 py-1.5 text-sm"
            />
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs text-[#5a5a5a] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
              className="accent-[#7B9E8B]"
            />
            Неактивные
          </label>
          {canEdit && (
            <button
              onClick={openCreate}
              className="ml-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#7B9E8B] hover:bg-[#5e7e6d] text-white text-xs font-semibold shadow-sm btn-animated"
            >
              <PlusIcon className="w-4 h-4" /> Добавить
            </button>
          )}
        </div>

        <div className="glass-panel-strong rounded-2xl flex-1 overflow-auto animate-fade-up">
          <table className="w-full text-sm border-collapse stagger-rows">
            <thead className="sticky top-0 bg-[#F3F5F7]/95 backdrop-blur border-b border-[#DFDEE1] text-left text-[11px] uppercase tracking-wider text-[#5e7e6d] z-10">
              <tr>
                <th className="py-3 px-4">Код</th>
                <th className="py-3 px-3">Название</th>
                <th className="py-3 px-3">Категория</th>
                <th className="py-3 px-3 text-center">Используется</th>
                <th className="py-3 px-3 text-center">Статус</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8EAEC]">
              {isLoading && (
                <tr>
                  <td colSpan={5} className="py-10 text-center">
                    <GoniometerAnimation compact caption="Загрузка аксессуаров…" />
                  </td>
                </tr>
              )}
              {!isLoading && items.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-sm text-[#919598]">
                    Аксессуары не найдены
                  </td>
                </tr>
              )}
              {!isLoading &&
                items.map((a, idx) => (
                  <tr
                    key={a.id}
                    style={{ animationDelay: `${Math.min(idx * 35, 350)}ms` }}
                    onClick={() => openEdit(a)}
                    className={`cursor-pointer transition-all duration-200 ${
                      selected?.id === a.id && !creating
                        ? 'bg-[#93B1A2]/18 ring-1 ring-inset ring-[#7B9E8B]'
                        : 'hover:bg-[#EAEFEE]/65'
                    }`}
                  >
                    <td className="py-3 px-4 font-mono text-xs text-[#5a5a5a] whitespace-nowrap">
                      {a.code}
                    </td>
                    <td className="py-3 px-3 font-medium text-[#3d3f40]">{a.name}</td>
                    <td className="py-3 px-3 text-[#7d8184]">{a.category || '—'}</td>
                    <td className="py-3 px-3 text-center text-xs text-[#5e7e6d] font-medium">
                      в {a.usageCount} приборах
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          a.isActive ? 'bg-[#93B1A2]/25 text-[#3d3f40]' : 'bg-gray-200 text-gray-600'
                        }`}
                      >
                        {a.isActive ? 'Активен' : 'Архив'}
                      </span>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {(selected || creating) && (
        <aside className="glass-panel-strong rounded-2xl w-[380px] shrink-0 flex flex-col overflow-hidden animate-drawer-in">
          <div className="px-5 py-4 border-b border-[#DFDEE1] flex items-center justify-between">
            <h2 className="font-semibold text-base text-[#3d3f40] truncate">
              {creating ? 'Новый аксессуар' : selected?.name}
            </h2>
            <button
              onClick={() => {
                setSelected(null);
                setCreating(false);
              }}
              className="w-8 h-8 rounded-xl hover:bg-[#EAEFEE] flex items-center justify-center text-[#5a5a5a] transition-transform hover:rotate-90 duration-200"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <div>
              <label className="block text-xs text-[#7d8184] mb-1">Код *</label>
              <input
                disabled={!canEdit}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Например, ACC-AUTO-6"
                className="glass-input w-full rounded-xl px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-[#7d8184] mb-1">Название *</label>
              <input
                disabled={!canEdit}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Например, Автоматический сменщик образцов"
                className="glass-input w-full rounded-xl px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[#7d8184] mb-1">Категория</label>
              <input
                disabled={!canEdit}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Подача образцов, Камеры, ПО…"
                className="glass-input w-full rounded-xl px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[#7d8184] mb-1">Описание</label>
              <textarea
                disabled={!canEdit}
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="glass-input w-full rounded-xl px-3 py-2 text-sm resize-y"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[#5a5a5a] cursor-pointer">
              <input
                disabled={!canEdit}
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="accent-[#7B9E8B]"
              />
              Активен в списке аксессуаров
            </label>
          </div>
          {canEdit && (
            <div className="px-5 py-3.5 border-t border-[#DFDEE1] flex items-center justify-between bg-white/50">
              {!creating && selected ? (
                <button
                  onClick={handleDelete}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8C4A4A] hover:bg-[#B56565]/12 px-2.5 py-1.5 rounded-xl transition"
                >
                  <TrashIcon className="w-4 h-4" /> В корзину
                </button>
              ) : (
                <span />
              )}
              <button
                disabled={saving}
                onClick={handleSave}
                className="px-4 py-2 rounded-xl bg-[#7B9E8B] hover:bg-[#5e7e6d] text-white text-xs font-semibold shadow-sm btn-animated disabled:opacity-60"
              >
                {saving ? 'Сохранение…' : 'Сохранить'}
              </button>
            </div>
          )}
        </aside>
      )}
    </div>
  );
};
