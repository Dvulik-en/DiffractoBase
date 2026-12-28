import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import type { DeviceDetail } from '../types';
import { formatDateRu } from '../utils/format';
import { CloseIcon, DownloadIcon } from './ui/Icons';

interface PassportModalProps {
  device: DeviceDetail;
  onClose: () => void;
}

export const PassportModal: React.FC<PassportModalProps> = ({ device, onClose }) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const deepLink = `${window.location.origin}/?device=${device.id}`;

  useEffect(() => {
    QRCode.toDataURL(deepLink, {
      width: 220,
      margin: 1,
      color: { dark: '#3d3f40', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [deepLink]);

  return createPortal(
    <div className="passport-print-root fixed inset-0 z-[250] flex items-center justify-center bg-[#3d3f40]/35 backdrop-blur-sm p-4">
      <div className="passport-print-card bg-white rounded-3xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-[#DFDEE1] animate-pop-in">
        {/* Modal Header */}
        <div className="no-print px-6 py-4 border-b border-[#DFDEE1] flex items-center justify-between bg-[#F9FBFC]">
          <div>
            <h2 className="font-semibold text-base text-[#3d3f40]">Паспорт комплектации и QR-этикетка</h2>
            <p className="text-xs text-[#7d8184]">{device.serialNumber} · {device.modelName}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#7B9E8B] hover:bg-[#5e7e6d] text-white text-xs font-semibold shadow-sm btn-animated"
            >
              <DownloadIcon className="w-3.5 h-3.5" />
              Печать / Сохранить PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl hover:bg-[#EAEFEE] flex items-center justify-center text-[#5a5a5a]"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable area */}
        <div id="print-passport-area" className="flex-1 overflow-y-auto p-6 space-y-6 bg-white">
          <div className="flex items-start justify-between gap-6 border-b border-[#DFDEE1] pb-5">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5">
                <img src="/assets/logo-icon.svg" alt="DiffractoBase" className="w-8 h-8 object-contain" />
                <span className="text-lg font-bold tracking-tight text-[#3d3f40]">DiffractoBase</span>
              </div>
              <div className="text-xl font-bold text-[#3d3f40] pt-1">{device.modelName}</div>
              <div className="text-sm font-mono text-[#5e7e6d] font-semibold">
                S/N: {device.serialNumber}
              </div>
              <div className="text-xs text-[#7d8184]">
                Статус: <span className="font-semibold text-[#3d3f40]">{device.statusName}</span>
                {device.sgpDate ? ` · Дата СГП: ${formatDateRu(device.sgpDate)}` : ''}
              </div>
            </div>

            {qrDataUrl && (
              <div className="flex flex-col items-center p-2.5 rounded-2xl border border-[#DFDEE1] bg-white shrink-0">
                <img src={qrDataUrl} alt="QR Code" className="w-28 h-28" />
                <span className="text-[9px] font-mono text-[#7d8184] mt-1">{device.serialNumber}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs">
            <div className="p-3 rounded-xl bg-[#F3F5F7]">
              <div className="text-[#7d8184] mb-0.5">Покупатель</div>
              <div className="font-medium text-[#3d3f40]">{device.customerName || '—'}</div>
            </div>
            <div className="p-3 rounded-xl bg-[#F3F5F7]">
              <div className="text-[#7d8184] mb-0.5">Грузополучатель</div>
              <div className="font-medium text-[#3d3f40]">{device.receiverName || '—'}</div>
            </div>
            <div className="p-3 rounded-xl bg-[#F3F5F7]">
              <div className="text-[#7d8184] mb-0.5">Номер ордера</div>
              <div className="font-medium text-[#3d3f40]">{device.orderNumber || '—'}</div>
            </div>
            <div className="p-3 rounded-xl bg-[#F3F5F7]">
              <div className="text-[#7d8184] mb-0.5">УоП (исполнение)</div>
              <div className="font-medium text-[#3d3f40]">{device.uopName || '—'}</div>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5e7e6d] mb-2">
              Комплектация и аксессуары ({device.accessories.length})
            </h3>
            {device.accessories.length === 0 ? (
              <div className="text-xs text-[#919598]">Аксессуары не указаны</div>
            ) : (
              <table className="w-full text-xs border-collapse border border-[#DFDEE1]">
                <thead className="bg-[#EAEFEE]">
                  <tr>
                    <th className="text-left p-2 border border-[#DFDEE1]">Код</th>
                    <th className="text-left p-2 border border-[#DFDEE1]">Наименование</th>
                    <th className="text-left p-2 border border-[#DFDEE1]">Категория</th>
                  </tr>
                </thead>
                <tbody>
                  {device.accessories.map((a) => (
                    <tr key={a.id}>
                      <td className="p-2 border border-[#DFDEE1] font-mono">{a.code}</td>
                      <td className="p-2 border border-[#DFDEE1] font-medium">{a.name}</td>
                      <td className="p-2 border border-[#DFDEE1] text-[#7d8184]">{a.category || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {device.extraEquipment && (
            <div className="space-y-1.5 text-xs">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5e7e6d]">
                Доп. комплектация
              </h3>
              <div className="p-3 rounded-xl bg-[#F3F5F7] whitespace-pre-line leading-relaxed text-[#3d3f40]">
                {device.extraEquipment}
              </div>
            </div>
          )}

          {(device.comments || device.extraRequirements) && (
            <div className="space-y-2 text-xs">
              {device.comments && (
                <div>
                  <span className="font-semibold text-[#5a5a5a]">Комментарии: </span>
                  <span className="text-[#7d8184]">{device.comments}</span>
                </div>
              )}
              {device.extraRequirements && (
                <div>
                  <span className="font-semibold text-[#5a5a5a]">Доп. требования: </span>
                  <span className="text-[#7d8184]">{device.extraRequirements}</span>
                </div>
              )}
            </div>
          )}

          <div className="pt-4 border-t border-dashed border-[#DFDEE1] text-[10px] text-[#919598] flex items-center justify-between">
            <span>Ссылка для QR: {deepLink}</span>
            <span>Сформировано: {new Date().toLocaleDateString('ru-RU')}</span>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
