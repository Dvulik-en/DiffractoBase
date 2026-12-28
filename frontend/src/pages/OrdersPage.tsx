import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { dictApi, ordersApi } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDateRu, getErrorMessage } from '../utils/format';
import { CloseIcon, PlusIcon, SearchIcon, TrashIcon } from '../components/ui/Icons';
import { CustomSelect } from '../components/ui/CustomSelect';
import { CustomDatePicker } from '../components/ui/CustomDatePicker';
import type { Order } from '../types';

export const OrdersPage: React.FC = () => {
  const { canEdit } = useAuth();
  const { showToast } = useToast();
  const qc = useQueryClient();

  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Order | null>(null);
  const [creating, setCreating] = useState(false);

  const [number, setNumber] = useState('');
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [orderDate, setOrderDate] = useState('');
  const [plannedShipDate, setPlannedShipDate] = useState('');
  const [status, setStatus] = useState('В работе');
  const [notes, setNotes] = useState('');

  const { data: orders = [] } = useQuery({
    queryKey: ['orders', search],
    queryFn: () => ordersApi.list({ search: search || undefined, includeInactive: true }),
  });

  const { data: counterparties = [] } = useQuery({
    queryKey: ['dict', 'counterparties'],
    queryFn: () => dictApi.counterparties(true),
  });

  const openEdit = (o: Order) => {
    setCreating(false);
    setSelected(o);
    setNumber(o.number);
    setCustomerId(o.customerId ?? null);
    setOrderDate(o.orderDate ?? '');
    setPlannedShipDate(o.plannedShipDate ?? '');
    setStatus(o.status ?? 'В работе');
    setNotes(o.notes ?? '');
  };

  const openCreate = () => {
    setSelected(null);
    setCreating(true);
    setNumber('');
    setCustomerId(null);
    setOrderDate('');
    setPlannedShipDate('');
    setStatus('В работе');
    setNotes('');
  };

  const handleSave = async () => {
    if (!number.trim()) return showToast('Введите номер заказа.', 'warning');
    try {
      const payload = {
        number: number.trim(),
        customerId,
        orderDate: orderDate || null,
        plannedShipDate: plannedShipDate || null,
        status: status.trim() || 'В работе',
        notes: notes.trim() || null,
        isActive: true,
      };
      const saved = creating
        ? await ordersApi.create(payload)
        : await ordersApi.update(selected!.id, { ...payload, version: selected!.version });
      showToast('Заказ сохранён.', 'success');
      qc.invalidateQueries({ queryKey: ['orders'] });
      openEdit(saved);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleDelete = async () => {
    if (!selected || !confirm('Переместить заказ в корзину?')) return;
    try {
      await ordersApi.softDelete(selected.id);
      showToast('Заказ перемещён в корзину.', 'success');
      qc.invalidateQueries({ queryKey: ['orders'] });
      setSelected(null);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  return (
    <div className="flex-1 flex gap-4 min-w-0 min-h-0">
      <div className="flex-1 flex flex-col gap-4 min-w-0 min-h-0">
        <div className="glass-panel rounded-2xl p-3 flex items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <SearchIcon className="w-4 h-4 text-[#6B7670] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск заказов…"
              className="glass-input w-full rounded-xl pl-9 pr-3 py-1.5 text-sm"
            />
          </div>
          {canEdit && (
            <button onClick={openCreate} className="ml-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#6F8F7D] hover:bg-[#577363] text-white text-xs font-semibold">
              <PlusIcon className="w-4 h-4" /> Добавить заказ
            </button>
          )}
        </div>

        <div className="glass-panel-strong rounded-2xl flex-1 overflow-auto">
          <table className="w-full text-sm border-collapse">
            <thead className="sticky top-0 bg-[#f1f5f3]/95 border-b border-[#6F8F7D]/18 text-left text-[11px] uppercase tracking-wider text-[#577363]">
              <tr>
                <th className="py-3 px-4">Номер заказа</th>
                <th className="py-3 px-3">Покупатель</th>
                <th className="py-3 px-3">Дата заказа</th>
                <th className="py-3 px-3">План. отгрузка</th>
                <th className="py-3 px-3">Статус</th>
                <th className="py-3 px-3 text-center">Приборов</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#6F8F7D]/10">
              {orders.map((o) => (
                <tr
                  key={o.id}
                  onClick={() => openEdit(o)}
                  className={`cursor-pointer transition ${selected?.id === o.id && !creating ? 'bg-[#6F8F7D]/12 ring-1 ring-inset ring-[#6F8F7D]' : 'hover:bg-[#E4ECE7]/45'}`}
                >
                  <td className="py-3 px-4 font-medium text-[#222926]">{o.number}</td>
                  <td className="py-3 px-3 text-[#3F4A45]">{o.customerName || '—'}</td>
                  <td className="py-3 px-3 text-[#6B7670] tabular-nums">{formatDateRu(o.orderDate)}</td>
                  <td className="py-3 px-3 text-[#3F4A45] tabular-nums">{formatDateRu(o.plannedShipDate)}</td>
                  <td className="py-3 px-3">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#6F8F7D]/18 text-[#36473E]">{o.status}</span>
                  </td>
                  <td className="py-3 px-3 text-center font-medium text-[#455C4F]">{o.devicesCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {(selected || creating) && (
        <aside className="glass-panel-strong rounded-2xl w-[360px] shrink-0 flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-[#6F8F7D]/18 flex items-center justify-between">
            <h2 className="font-semibold text-base text-[#222926]">{creating ? 'Новый заказ' : selected?.number}</h2>
            <button onClick={() => { setSelected(null); setCreating(false); }} className="w-8 h-8 rounded-xl hover:bg-[#E4ECE7]/80 flex items-center justify-center text-[#6B7670]">
              <CloseIcon className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
            <div>
              <label className="block text-xs text-[#6B7670] mb-1">Номер заказа *</label>
              <input disabled={!canEdit} value={number} onChange={(e) => setNumber(e.target.value)} className="glass-input w-full rounded-xl px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-[#7d8184] mb-1">Покупатель</label>
              <CustomSelect
                disabled={!canEdit}
                className="w-full"
                value={customerId ? String(customerId) : ''}
                onChange={(val) => setCustomerId(val ? Number(val) : null)}
                placeholder="Не выбран"
                options={[
                  { value: '', label: 'Не выбран' },
                  ...counterparties.map((c) => ({ value: String(c.id), label: c.name })),
                ]}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#7d8184] mb-1">Дата заказа</label>
                <CustomDatePicker disabled={!canEdit} className="w-full" value={orderDate} onChange={setOrderDate} />
              </div>
              <div>
                <label className="block text-xs text-[#7d8184] mb-1">План. отгрузка</label>
                <CustomDatePicker disabled={!canEdit} className="w-full" value={plannedShipDate} onChange={setPlannedShipDate} />
              </div>
            </div>
            <div>
              <label className="block text-xs text-[#6B7670] mb-1">Статус</label>
              <input disabled={!canEdit} value={status} onChange={(e) => setStatus(e.target.value)} className="glass-input w-full rounded-xl px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-[#6B7670] mb-1">Заметки</label>
              <textarea disabled={!canEdit} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className="glass-input w-full rounded-xl px-3 py-2 text-sm resize-none" />
            </div>
          </div>
          {canEdit && (
            <div className="px-5 py-3.5 border-t border-[#6F8F7D]/18 flex items-center justify-between bg-white/40">
              {!creating && selected ? (
                <button onClick={handleDelete} className="inline-flex items-center gap-1.5 text-xs text-[#8C4A4A] px-2.5 py-1.5 rounded-xl hover:bg-[#B56565]/12">
                  <TrashIcon className="w-4 h-4" /> В корзину
                </button>
              ) : <span />}
              <button onClick={handleSave} className="px-4 py-2 rounded-xl bg-[#6F8F7D] hover:bg-[#577363] text-white text-xs font-semibold">
                Сохранить
              </button>
            </div>
          )}
        </aside>
      )}
    </div>
  );
};
