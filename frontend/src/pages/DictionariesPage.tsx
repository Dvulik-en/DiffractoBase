import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dictApi } from '../api/endpoints';

type DictTab = 'counterparties' | 'statuses' | 'uop' | 'models';

export const DictionariesPage: React.FC = () => {
  const [tab, setTab] = useState<DictTab>('counterparties');

  // Strictly read-only, derived ONLY from active (non-trashed) devices in the "Приборы" tab
  const { data: counterparties = [] } = useQuery({
    queryKey: ['dict', 'counterparties', 'active-devices'],
    queryFn: () => dictApi.counterparties(true, true),
  });
  const { data: statuses = [] } = useQuery({
    queryKey: ['dict', 'statuses', 'active-devices'],
    queryFn: () => dictApi.statuses(true, true),
  });
  const { data: uop = [] } = useQuery({
    queryKey: ['dict', 'uop', 'active-devices'],
    queryFn: () => dictApi.uop(true, true),
  });
  const { data: models = [] } = useQuery({
    queryKey: ['dict', 'models', 'active-devices'],
    queryFn: () => dictApi.models(true, true),
  });

  return (
    <div className="flex-1 flex flex-col gap-4 min-w-0 min-h-0">
      <div className="glass-panel rounded-2xl p-2.5 flex flex-wrap items-center gap-2">
        {([
          ['counterparties', 'Контрагенты (покупатели и грузополучатели)'],
          ['statuses', 'Статусы приборов'],
          ['uop', 'УоП'],
          ['models', 'Модели приборов'],
        ] as [DictTab, string][]).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition ${
              tab === id ? 'bg-[#7B9E8B] text-white shadow-sm' : 'text-[#5a5a5a] hover:bg-[#EAEFEE]/80'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="glass-panel rounded-2xl px-4 py-2.5 text-xs text-[#5a5a5a] border border-[#A3BBB5]/45 bg-[#EAEFEE]/45">
        Режим <strong>только для просмотра</strong>. Данные формируются автоматически из активных приборов во вкладке «Приборы».
        Значения приборов, отправленных в «Корзину», здесь не отображаются.
      </div>

      <div className="glass-panel-strong rounded-2xl flex-1 overflow-auto">
        <table className="w-full text-sm border-collapse stagger-rows">
          <thead className="sticky top-0 bg-[#F3F5F7]/95 border-b border-[#DFDEE1] text-left text-[11px] uppercase tracking-wider text-[#5e7e6d]">
            <tr>
              <th className="py-3 px-4">Значение</th>
              <th className="py-3 px-3">Детали</th>
              <th className="py-3 px-3 text-center">В активных приборах</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8EAEC]">
            {tab === 'counterparties' && counterparties.map((c) => (
              <tr key={c.id} className="hover:bg-[#EAEFEE]/45">
                <td className="py-3 px-4 font-medium text-[#3d3f40]">{c.name}</td>
                <td className="py-3 px-3 text-[#7d8184] text-xs">{[c.city, c.taxId && `ИНН/УНП: ${c.taxId}`, c.type].filter(Boolean).join(' · ')}</td>
                <td className="py-3 px-3 text-center text-xs font-semibold text-[#5e7e6d]">{c.usageCount}</td>
              </tr>
            ))}
            {tab === 'counterparties' && counterparties.length === 0 && (
              <tr><td colSpan={3} className="py-10 text-center text-xs text-[#919598]">Нет контрагентов в активных приборах</td></tr>
            )}

            {tab === 'statuses' && statuses.map((s) => (
              <tr key={s.id} className="hover:bg-[#EAEFEE]/45">
                <td className="py-3 px-4">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-medium text-white" style={{ backgroundColor: s.colorHex }}>{s.name}</span>
                </td>
                <td className="py-3 px-3 text-[#7d8184] text-xs">{s.category}{s.isFinal ? ' · финальный' : ''}</td>
                <td className="py-3 px-3 text-center text-xs font-semibold text-[#5e7e6d]">{s.usageCount}</td>
              </tr>
            ))}
            {tab === 'statuses' && statuses.length === 0 && (
              <tr><td colSpan={3} className="py-10 text-center text-xs text-[#919598]">Нет статусов в активных приборах</td></tr>
            )}

            {tab === 'uop' && uop.map((u) => (
              <tr key={u.id} className="hover:bg-[#EAEFEE]/45">
                <td className="py-3 px-4 font-mono text-sm font-medium text-[#3d3f40]">{u.name}</td>
                <td className="py-3 px-3 text-[#7d8184] text-xs">{u.description || 'Код УоП'}</td>
                <td className="py-3 px-3 text-center text-xs font-semibold text-[#5e7e6d]">{u.usageCount}</td>
              </tr>
            ))}
            {tab === 'uop' && uop.length === 0 && (
              <tr><td colSpan={3} className="py-10 text-center text-xs text-[#919598]">Нет УоП в активных приборах</td></tr>
            )}

            {tab === 'models' && models.map((m) => (
              <tr key={m.id} className="hover:bg-[#EAEFEE]/45">
                <td className="py-3 px-4 font-medium text-[#3d3f40]">{m.name}</td>
                <td className="py-3 px-3 text-[#7d8184] text-xs">{[m.manufacturer, m.description].filter(Boolean).join(' · ') || '—'}</td>
                <td className="py-3 px-3 text-center text-xs font-semibold text-[#5e7e6d]">{m.usageCount}</td>
              </tr>
            ))}
            {tab === 'models' && models.length === 0 && (
              <tr><td colSpan={3} className="py-10 text-center text-xs text-[#919598]">Нет моделей в активных приборах</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
