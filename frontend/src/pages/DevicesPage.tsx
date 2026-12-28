import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { devicesApi, dictApi } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDateRu, getErrorMessage } from '../utils/format';
import { CircularProgress } from '../components/ui/CircularProgress';
import { CustomSelect } from '../components/ui/CustomSelect';
import { CustomDatePicker } from '../components/ui/CustomDatePicker';
import { DownloadIcon, PlusIcon, SearchIcon, UploadIcon } from '../components/ui/Icons';
import { DeviceDrawer } from '../components/DeviceDrawer';
import { ImportExcelModal } from '../components/ImportExcelModal';
import { GoniometerAnimation } from '../components/GoniometerAnimation';

interface DevicesPageProps {
  globalSearch: string;
}

export const DevicesPage: React.FC<DevicesPageProps> = ({ globalSearch }) => {
  const { canEdit } = useAuth();
  const { showToast } = useToast();

  const [localSearch, setLocalSearch] = useState('');
  const [statusId, setStatusId] = useState<string>('');
  const [customerId, setCustomerId] = useState<string>('');
  const [sgpFrom, setSgpFrom] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [sortBy, setSortBy] = useState('updatedAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [showImport, setShowImport] = useState(false);

  // Support QR deep-link: /?device=123
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const idParam = params.get('device');
    if (idParam && /^\d+$/.test(idParam)) {
      setSelectedId(Number(idParam));
      setIsCreating(false);
    }
  }, []);

  const effectiveSearch = (localSearch || globalSearch).trim() || undefined;

  const { data: kpi } = useQuery({
    queryKey: ['devices', 'kpi', includeInactive],
    queryFn: () => devicesApi.kpi(includeInactive),
  });

  // Only show statuses & customers actually present in ACTIVE (non-trashed) devices
  const { data: statuses = [] } = useQuery({
    queryKey: ['dict', 'statuses', 'active-devices'],
    queryFn: () => dictApi.statuses(true, true),
  });

  const { data: counterparties = [] } = useQuery({
    queryKey: ['dict', 'counterparties', 'active-devices'],
    queryFn: () => dictApi.counterparties(true, true),
  });

  // Auto-reset filters if selected option disappeared after deleting/moving devices to trash
  useEffect(() => {
    if (statusId && !statuses.some((s) => String(s.id) === statusId)) {
      setStatusId('');
    }
  }, [statuses, statusId]);

  useEffect(() => {
    if (customerId && !counterparties.some((c) => String(c.id) === customerId)) {
      setCustomerId('');
    }
  }, [counterparties, customerId]);

  const queryParams = {
    search: effectiveSearch,
    statusId: statusId ? Number(statusId) : undefined,
    customerId: customerId ? Number(customerId) : undefined,
    sgpFrom: sgpFrom || undefined,
    includeInactive,
    sortBy,
    sortDir,
    page,
    pageSize: 25,
  };

  const { data, isLoading } = useQuery({
    queryKey: ['devices', 'list', queryParams],
    queryFn: () => devicesApi.list(queryParams),
  });

  const total = kpi?.total || 0;
  const pct = (val: number) => (total > 0 ? (val / total) * 100 : 0);

  const toggleSort = (col: string) => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(col);
      setSortDir('asc');
    }
  };

  const sortArrow = (col: string) =>
    sortBy === col ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '';

  const handleExport = async () => {
    try {
      await devicesApi.exportExcel({
        search: effectiveSearch,
        statusId: statusId ? Number(statusId) : undefined,
        customerId: customerId ? Number(customerId) : undefined,
        sgpFrom: sgpFrom || undefined,
        includeInactive,
      });
      showToast('Экспорт в Excel выполнен.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  return (
    <div className="flex-1 flex gap-4 min-w-0 min-h-0">
      <div className="flex-1 flex flex-col gap-4 min-w-0 min-h-0">
        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 shrink-0">
          {[
            { label: 'Всего приборов', value: kpi?.total ?? 0, percent: 100, color: '#5e7e6d' },
            { label: 'На производстве', value: kpi?.inProduction ?? 0, percent: pct(kpi?.inProduction ?? 0), color: '#93B1A2' },
            { label: 'На складе', value: kpi?.inStock ?? 0, percent: pct(kpi?.inStock ?? 0), color: '#6b8ba0' },
            { label: 'Отгружено', value: kpi?.shipped ?? 0, percent: pct(kpi?.shipped ?? 0), color: '#7B9E8B' },
          ].map((c, idx) => (
            <div
              key={c.label}
              style={{ animationDelay: `${idx * 55}ms` }}
              className="glass-card glass-card-hover rounded-2xl p-4 flex items-center justify-between gap-3 animate-fade-up"
            >
              <div>
                <div className="text-xs text-[#7d8184]">{c.label}</div>
                <div className="text-2xl font-semibold text-[#3d3f40] mt-0.5 tabular-nums">{c.value}</div>
              </div>
              <CircularProgress percent={c.percent} color={c.color} />
            </div>
          ))}
        </div>

        {/* Filter Bar with Custom Glass Select & Calendar */}
        <div className="glass-panel rounded-2xl p-3 flex flex-wrap items-center gap-2.5 shrink-0 animate-fade-up">
          <div className="relative flex-1 min-w-[170px]">
            <SearchIcon className="w-4 h-4 text-[#7d8184] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => {
                setLocalSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Фильтр по реестру…"
              className="glass-input w-full rounded-xl pl-9 pr-3 py-1.5 text-sm"
            />
          </div>

          <CustomSelect
            compact
            value={statusId}
            onChange={(val) => { setStatusId(val); setPage(1); }}
            placeholder="Все статусы"
            className="min-w-[140px]"
            options={[
              { value: '', label: 'Все статусы' },
              ...statuses.map((s) => ({ value: String(s.id), label: s.name, colorDot: s.colorHex })),
            ]}
          />

          <CustomSelect
            compact
            value={customerId}
            onChange={(val) => { setCustomerId(val); setPage(1); }}
            placeholder="Все покупатели"
            className="min-w-[150px] max-w-[200px]"
            options={[
              { value: '', label: 'Все покупатели' },
              ...counterparties.map((c) => ({ value: String(c.id), label: c.name })),
            ]}
          />

          <CustomDatePicker
            compact
            value={sgpFrom}
            onChange={(val) => { setSgpFrom(val); setPage(1); }}
            placeholder="Дата СГП от"
            className="min-w-[126px]"
          />

          <label className="inline-flex items-center gap-1.5 text-xs text-[#5a5a5a] cursor-pointer select-none px-1">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => {
                setIncludeInactive(e.target.checked);
                setPage(1);
              }}
              className="accent-[#7B9E8B] rounded"
            />
            Архивные
          </label>

          {canEdit && (
            <button
              type="button"
              onClick={() => setShowImport(true)}
              title="Импорт / бесшовное обновление из Excel или CSV"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-input text-xs font-medium text-[#3d3f40] hover:bg-white transition"
            >
              <UploadIcon className="w-3.5 h-3.5 text-[#7B9E8B]" />
              Импорт
            </button>
          )}

          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-input text-xs font-medium text-[#3d3f40] hover:bg-white transition"
          >
            <DownloadIcon className="w-3.5 h-3.5 text-[#7B9E8B]" />
            Экспорт
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={() => {
                setSelectedId(null);
                setIsCreating(true);
              }}
              title="Добавить прибор"
              className="inline-flex items-center justify-center w-9 h-8 rounded-xl bg-[#7B9E8B] hover:bg-[#5e7e6d] active:scale-95 text-white shadow-sm transition"
            >
              <PlusIcon className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Table */}
        <div className="glass-panel-strong rounded-2xl flex-1 min-h-0 flex flex-col overflow-hidden animate-fade-up">
          <div className="overflow-auto flex-1">
            <table className="w-full text-sm border-collapse stagger-rows">
              <thead className="sticky top-0 z-10 bg-[#F3F5F7]/95 backdrop-blur border-b border-[#DFDEE1] text-left text-[11px] uppercase tracking-wider text-[#5e7e6d]">
                <tr>
                  <th className="py-3 px-4 cursor-pointer select-none hover:text-[#3d3f40]" onClick={() => toggleSort('serialNumber')}>
                    Серийный №{sortArrow('serialNumber')}
                  </th>
                  <th className="py-3 px-3 cursor-pointer select-none hover:text-[#3d3f40]" onClick={() => toggleSort('model')}>
                    Модель{sortArrow('model')}
                  </th>
                  <th className="py-3 px-3">Ордер</th>
                  <th className="py-3 px-3 cursor-pointer select-none hover:text-[#3d3f40]" onClick={() => toggleSort('sgpDate')}>
                    Дата СГП{sortArrow('sgpDate')}
                  </th>
                  <th className="py-3 px-3 cursor-pointer select-none hover:text-[#3d3f40]" onClick={() => toggleSort('status')}>
                    Статус{sortArrow('status')}
                  </th>
                  <th className="py-3 px-3 cursor-pointer select-none hover:text-[#3d3f40]" onClick={() => toggleSort('customer')}>
                    Покупатель{sortArrow('customer')}
                  </th>
                  <th className="py-3 px-3 text-center">Компл.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EAEC]">
                {isLoading && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center">
                      <GoniometerAnimation compact caption="Загрузка реестра приборов…" />
                    </td>
                  </tr>
                )}
                {!isLoading && data?.items.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-[#919598]">
                      Записи не найдены
                    </td>
                  </tr>
                )}
                {data?.items.map((row, idx) => {
                  const isSelected = !isCreating && selectedId === row.id;
                  return (
                    <tr
                      key={row.id}
                      style={{ animationDelay: `${Math.min(idx * 30, 360)}ms` }}
                      onClick={() => {
                        setIsCreating(false);
                        setSelectedId(row.id);
                      }}
                      className={`cursor-pointer transition-all duration-150 ${
                        isSelected
                          ? 'bg-[#93B1A2]/18 ring-1 ring-inset ring-[#7B9E8B]'
                          : 'hover:bg-[#EAEFEE]/65'
                      }`}
                    >
                      <td className="py-3 px-4 font-medium text-[#3d3f40] whitespace-nowrap">
                        {row.serialNumber}
                      </td>
                      <td className="py-3 px-3 text-[#5a5a5a] whitespace-nowrap">{row.modelName}</td>
                      <td className="py-3 px-3 text-[#7d8184] whitespace-nowrap">{row.orderNumber || '—'}</td>
                      <td className="py-3 px-3 text-[#5a5a5a] whitespace-nowrap tabular-nums">
                        {formatDateRu(row.sgpDate)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium text-white shadow-sm"
                          style={{ backgroundColor: row.statusColorHex }}
                        >
                          {row.statusName}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-[#5a5a5a] max-w-[200px] truncate">
                        {row.customerName || '—'}
                      </td>
                      <td className="py-3 px-3 text-center text-xs text-[#5e7e6d] font-medium">
                        {row.accessoriesCount > 0 ? row.accessoriesCount : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-2.5 border-t border-[#DFDEE1] flex items-center justify-between text-xs text-[#7d8184] bg-white/40">
            <span>Всего: {data?.totalCount ?? 0}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded-lg glass-input disabled:opacity-40"
              >
                Назад
              </button>
              <span className="tabular-nums">Стр. {page}</span>
              <button
                type="button"
                disabled={!data || page * data.pageSize >= data.totalCount}
                onClick={() => setPage((p) => p + 1)}
                className="px-2.5 py-1 rounded-lg glass-input disabled:opacity-40"
              >
                Вперёд
              </button>
            </div>
          </div>
        </div>
      </div>

      {(isCreating || selectedId !== null) && (
        <DeviceDrawer
          deviceId={selectedId}
          isCreating={isCreating}
          onClose={() => {
            setSelectedId(null);
            setIsCreating(false);
          }}
          onSaved={(saved) => {
            setIsCreating(false);
            setSelectedId(saved.id);
          }}
          onDeleted={() => {
            setSelectedId(null);
            setIsCreating(false);
          }}
        />
      )}

      {showImport && <ImportExcelModal onClose={() => setShowImport(false)} />}
    </div>
  );
};
