import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { auditApi } from '../api/endpoints';
import { formatDateTimeRu } from '../utils/format';
import { SearchIcon } from '../components/ui/Icons';
import { CustomSelect } from '../components/ui/CustomSelect';

export const AuditPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const [entityType, setEntityType] = useState('');
  const [page, setPage] = useState(1);

  const { data } = useQuery({
    queryKey: ['audit', search, entityType, page],
    queryFn: () => auditApi.list({ search: search || undefined, entityType: entityType || undefined, page, pageSize: 50 }),
  });

  return (
    <div className="flex-1 flex flex-col gap-4 min-w-0 min-h-0">
      <div className="glass-panel rounded-2xl p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 max-w-sm">
          <SearchIcon className="w-4 h-4 text-[#6B7670] absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Поиск по пользователю, ID, diff…" className="glass-input w-full rounded-xl pl-9 pr-3 py-1.5 text-sm" />
        </div>
        <CustomSelect
          compact
          value={entityType}
          onChange={(v) => { setEntityType(v); setPage(1); }}
          className="min-w-[165px]"
          options={[
            { value: '', label: 'Все объекты' },
            { value: 'Device', label: 'Приборы' },
            { value: 'Accessory', label: 'Аксессуары' },
            { value: 'Order', label: 'Заказы' },
            { value: 'Auth', label: 'Аутентификация' },
            { value: 'User', label: 'Пользователи' },
            { value: 'Backup', label: 'Бэкапы' },
          ]}
        />
      </div>

      <div className="glass-panel-strong rounded-2xl flex-1 overflow-auto">
        <table className="w-full text-xs border-collapse stagger-rows">
          <thead className="sticky top-0 bg-[#f1f5f3]/95 border-b border-[#6F8F7D]/18 text-left text-[11px] uppercase tracking-wider text-[#577363]">
            <tr>
              <th className="py-3 px-4">Время</th>
              <th className="py-3 px-3">Пользователь</th>
              <th className="py-3 px-3">Действие</th>
              <th className="py-3 px-3">Сущность</th>
              <th className="py-3 px-3">IP / Request ID</th>
              <th className="py-3 px-3">Детали (diff)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#6F8F7D]/10">
            {data?.items.map((log) => (
              <tr key={log.id} className="hover:bg-[#E4ECE7]/35">
                <td className="py-2.5 px-4 whitespace-nowrap tabular-nums text-[#3F4A45]">{formatDateTimeRu(log.timestampUtc)}</td>
                <td className="py-2.5 px-3 font-medium text-[#222926]">{log.username || '—'}</td>
                <td className="py-2.5 px-3">
                  <span className="px-2 py-0.5 rounded-full bg-[#6F8F7D]/18 text-[#36473E] font-medium">{log.action}</span>
                </td>
                <td className="py-2.5 px-3 text-[#3F4A45]">{log.entityType} #{log.entityId}</td>
                <td className="py-2.5 px-3 font-mono text-[11px] text-[#6B7670]">{log.ipAddress || '—'}</td>
                <td className="py-2.5 px-3 font-mono text-[10px] text-[#6B7670] max-w-[320px] truncate" title={log.diffJson || ''}>
                  {log.diffJson || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
