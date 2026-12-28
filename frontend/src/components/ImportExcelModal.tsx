import React, { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { devicesApi } from '../api/endpoints';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../utils/format';
import { CloseIcon, UploadIcon } from './ui/Icons';
import type { ImportResult } from '../types';

interface ImportExcelModalProps {
  onClose: () => void;
}

export const ImportExcelModal: React.FC<ImportExcelModalProps> = ({ onClose }) => {
  const { showToast } = useToast();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  const runImport = async (dryRun: boolean) => {
    if (!file) return;
    setLoading(true);
    try {
      const res = await devicesApi.importExcel(file, dryRun);
      setResult(res);
      if (!dryRun) {
        qc.invalidateQueries({ queryKey: ['devices'] });
        qc.invalidateQueries({ queryKey: ['dict'] });
        showToast(`Импорт завершён: создано ${res.created}, обновлено ${res.updated}.`, 'success');
      }
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-[#3d3f40]/30 backdrop-blur-sm p-4">
      <div className="glass-panel-strong rounded-3xl w-full max-w-lg p-6 space-y-5 animate-pop-in">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold text-base text-[#3d3f40]">Импорт и бесшовное обновление реестра</h2>
            <p className="text-xs text-[#7d8184] mt-0.5">
              Загрузите `.xlsx` или `.csv` — существующие приборы обновятся по серийному номеру, новые добавятся.
            </p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-xl hover:bg-[#EAEFEE] flex items-center justify-center text-[#5a5a5a]">
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.csv"
          className="hidden"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setResult(null);
          }}
        />

        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="w-full py-8 px-4 rounded-2xl border-2 border-dashed border-[#A3BBB5] bg-[#EAEFEE]/40 hover:bg-[#EAEFEE]/80 transition flex flex-col items-center gap-2 text-[#5a5a5a]"
        >
          <UploadIcon className="w-7 h-7 text-[#7B9E8B]" />
          <span className="text-sm font-medium">
            {file ? file.name : 'Нажмите, чтобы выбрать файл Excel (.xlsx) или CSV'}
          </span>
          <span className="text-[11px] text-[#7d8184]">
            Колонки: Серийный номер, Модель, Ордер, УоП, Дата СГП, Статус, Покупатель, Грузополучатель, Комментарии
          </span>
        </button>

        {result && (
          <div className="rounded-2xl bg-[#F3F5F7] border border-[#DFDEE1] p-4 space-y-2 text-xs">
            <div className="font-semibold text-[#3d3f40]">
              {result.dryRun ? 'Результат предпросмотра (без записи в БД):' : 'Результат импорта:'}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded-xl bg-white">
                <div className="text-lg font-bold text-[#7B9E8B]">{result.created}</div>
                <div className="text-[#7d8184]">Создано</div>
              </div>
              <div className="p-2 rounded-xl bg-white">
                <div className="text-lg font-bold text-[#5E7B8C]">{result.updated}</div>
                <div className="text-[#7d8184]">Обновлено</div>
              </div>
              <div className="p-2 rounded-xl bg-white">
                <div className="text-lg font-bold text-[#b56565]">{result.skipped}</div>
                <div className="text-[#7d8184]">Пропущено</div>
              </div>
            </div>
            {result.errors.length > 0 && (
              <div className="max-h-24 overflow-y-auto text-[11px] text-[#7A3535] bg-[#fff5f5] rounded-xl p-2 border border-[#b56565]/25 space-y-0.5">
                {result.errors.map((e, i) => <div key={i}>{e}</div>)}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={!file || loading}
            onClick={() => runImport(true)}
            className="px-3.5 py-2 rounded-xl glass-input text-xs font-medium text-[#3d3f40] hover:bg-white disabled:opacity-50"
          >
            Предпросмотр
          </button>
          <button
            type="button"
            disabled={!file || loading}
            onClick={() => runImport(false)}
            className="px-4 py-2 rounded-xl bg-[#7B9E8B] hover:bg-[#5e7e6d] text-white text-xs font-semibold shadow-sm disabled:opacity-50"
          >
            {loading ? 'Обработка…' : 'Импортировать и обновить'}
          </button>
        </div>
      </div>
    </div>
  );
};
