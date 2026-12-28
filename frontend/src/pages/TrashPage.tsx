import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { accessoriesApi, devicesApi } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDateTimeRu, getErrorMessage } from '../utils/format';

type TrashTab = 'devices' | 'accessories';

export const TrashPage: React.FC = () => {
  const { canEdit, isAdmin } = useAuth();
  const { showToast } = useToast();
  const qc = useQueryClient();
  const [tab, setTab] = useState<TrashTab>('devices');

  const { data: devices } = useQuery({
    queryKey: ['devices', 'trash'],
    queryFn: () => devicesApi.list({ onlyDeleted: true, pageSize: 100 }),
    enabled: tab === 'devices',
  });
  const { data: accessories = [] } = useQuery({
    queryKey: ['accessories', 'trash'],
    queryFn: () => accessoriesApi.list({ onlyDeleted: true }),
    enabled: tab === 'accessories',
  });

  const handleRestore = async (id: number) => {
    try {
      if (tab === 'devices') await devicesApi.restore(id);
      else await accessoriesApi.restore(id);
      showToast('Запись восстановлена.', 'success');
      qc.invalidateQueries();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handlePurge = async (id: number) => {
    if (!confirm('Окончательно удалить запись? Это действие необратимо.')) return;
    try {
      if (tab === 'devices') await devicesApi.purge(id);
      else await accessoriesApi.purge(id);
      showToast('Запись окончательно удалена.', 'success');
      qc.invalidateQueries();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  return (
    <div className="flex-1 flex flex-col gap-4 min-w-0 min-h-0">
      <div className="glass-panel rounded-2xl p-2.5 flex items-center gap-2">
        {([['devices', 'Приборы'], ['accessories', 'Аксессуары']] as [TrashTab, string][]).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition ${tab === id ? 'bg-[#6F8F7D] text-white' : 'text-[#3F4A45] hover:bg-[#E4ECE7]/75'}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="glass-panel-strong rounded-2xl flex-1 overflow-auto">
        <table className="w-full text-sm border-collapse stagger-rows">
          <thead className="sticky top-0 bg-[#f1f5f3]/95 border-b border-[#6F8F7D]/18 text-left text-[11px] uppercase tracking-wider text-[#577363]">
            <tr>
              <th className="py-3 px-4">Объект</th>
              <th className="py-3 px-3">Удалено</th>
              <th className="py-3 px-4 text-right">Действия</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#6F8F7D]/10">
            {tab === 'devices' && devices?.items.map((d) => (
              <tr key={d.id}>
                <td className="py-3 px-4">
                  <div className="font-medium text-[#222926]">{d.serialNumber}</div>
                  <div className="text-xs text-[#6B7670]">{d.modelName}</div>
                </td>
                <td className="py-3 px-3 text-xs text-[#6B7670]">{formatDateTimeRu(d.deletedAtUtc)}</td>
                <td className="py-3 px-4 text-right space-x-2">
                  {canEdit && (
                    <button onClick={() => handleRestore(d.id)} className="px-2.5 py-1 rounded-lg bg-[#6F8F7D]/18 text-[#36473E] text-xs font-medium hover:bg-[#6F8F7D]/28">
                      Восстановить
                    </button>
                  )}
                  {isAdmin && (
                    <button onClick={() => handlePurge(d.id)} className="px-2.5 py-1 rounded-lg bg-[#B56565]/15 text-[#7A3535] text-xs font-medium hover:bg-[#B56565]/25">
                      Удалить навсегда
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {tab === 'accessories' && accessories.map((a) => (
              <tr key={a.id}>
                <td className="py-3 px-4">
                  <div className="font-medium text-[#222926]">{a.name}</div>
                  <div className="text-xs text-[#6B7670]">{a.code}</div>
                </td>
                <td className="py-3 px-3 text-xs text-[#6B7670]">{formatDateTimeRu(a.deletedAtUtc)}</td>
                <td className="py-3 px-4 text-right space-x-2">
                  {canEdit && (
                    <button onClick={() => handleRestore(a.id)} className="px-2.5 py-1 rounded-lg bg-[#6F8F7D]/18 text-[#36473E] text-xs font-medium">
                      Восстановить
                    </button>
                  )}
                  {isAdmin && (
                    <button onClick={() => handlePurge(a.id)} className="px-2.5 py-1 rounded-lg bg-[#B56565]/15 text-[#7A3535] text-xs font-medium">
                      Удалить навсегда
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
