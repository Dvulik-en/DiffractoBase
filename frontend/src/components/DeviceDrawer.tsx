import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { accessoriesApi, devicesApi, dictApi, documentsApi } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatDateTimeRu, getErrorMessage } from '../utils/format';
import { getActionLabel, parseAuditDiff } from '../utils/auditFormat';
import { CustomSelect } from './ui/CustomSelect';
import { CustomDatePicker } from './ui/CustomDatePicker';
import { MultiSelectTags } from './ui/MultiSelectTags';
import { SuggestInput } from './ui/SuggestInput';
import { CloseIcon, DownloadIcon, PlusIcon, TrashIcon, UploadIcon } from './ui/Icons';
import { PassportModal } from './PassportModal';
import { PdfPreviewPane } from './PdfPreviewPane';
import { GoniometerAnimation } from './GoniometerAnimation';
import type { DeviceDetail, DeviceDocument } from '../types';

interface DeviceDrawerProps {
  deviceId: number | null;
  isCreating: boolean;
  onClose: () => void;
  onSaved: (device: DeviceDetail) => void;
  onDeleted: () => void;
}

type DrawerTab = 'card' | 'docs' | 'history';

export const DeviceDrawer: React.FC<DeviceDrawerProps> = ({
  deviceId,
  isCreating,
  onClose,
  onSaved,
  onDeleted,
}) => {
  const { canEdit, isAdmin } = useAuth();
  const { showToast } = useToast();
  const qc = useQueryClient();
  const docRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<DrawerTab>('card');
  const [showPassport, setShowPassport] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<DeviceDocument | null>(null);
  const [docCategory, setDocCategory] = useState('');
  const [docNote, setDocNote] = useState('');
  const [docUploading, setDocUploading] = useState(false);
  const [newSectionName, setNewSectionName] = useState('');
  const [creatingSection, setCreatingSection] = useState(false);

  const { data: detail, isLoading } = useQuery({
    queryKey: ['device', deviceId],
    queryFn: () => devicesApi.get(deviceId!),
    enabled: !!deviceId && !isCreating,
  });

  const { data: sections = [] } = useQuery({
    queryKey: ['document-sections'],
    queryFn: () => documentsApi.sections(false),
    enabled: tab === 'docs',
  });

  useEffect(() => {
    if (!docCategory && sections.length > 0) {
      setDocCategory(sections[0].name);
    }
  }, [sections, docCategory]);

  const { data: docs = [] } = useQuery({
    queryKey: ['device', deviceId, 'documents'],
    queryFn: () => documentsApi.list(deviceId!),
    enabled: !!deviceId && !isCreating && tab === 'docs',
  });

  const { data: auditItems = [] } = useQuery({
    queryKey: ['device', deviceId, 'audit'],
    queryFn: () => devicesApi.audit(deviceId!),
    enabled: !!deviceId && !isCreating && tab === 'history',
  });

  const { data: models = [] } = useQuery({
    queryKey: ['dict', 'models', 'active-devices'],
    queryFn: () => dictApi.models(true, true),
  });
  const { data: statuses = [] } = useQuery({
    queryKey: ['dict', 'statuses'],
    queryFn: () => dictApi.statuses(false),
  });
  const { data: uopOptions = [] } = useQuery({
    queryKey: ['dict', 'uop', 'active-devices'],
    queryFn: () => dictApi.uop(true, true),
  });
  const { data: counterparties = [] } = useQuery({
    queryKey: ['dict', 'counterparties', 'active-devices'],
    queryFn: () => dictApi.counterparties(true, true),
  });
  const { data: accessories = [] } = useQuery({
    queryKey: ['accessories', 'active'],
    queryFn: () => accessoriesApi.list({ includeInactive: false }),
  });

  const [serialNumber, setSerialNumber] = useState('');
  const [modelText, setModelText] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [uopText, setUopText] = useState('');
  const [sgpDate, setSgpDate] = useState('');
  const [statusId, setStatusId] = useState<number | null>(null);
  const [customerText, setCustomerText] = useState('');
  const [receiverText, setReceiverText] = useState('');
  const [comments, setComments] = useState('');
  const [extraEquipment, setExtraEquipment] = useState('');
  const [extraRequirements, setExtraRequirements] = useState('');
  const [accessoryIds, setAccessoryIds] = useState<number[]>([]);
  const [version, setVersion] = useState<number | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTab('card');
    setPreviewDoc(null);
  }, [deviceId, isCreating]);

  useEffect(() => {
    if (isCreating) {
      setSerialNumber('');
      setModelText('');
      setOrderNumber('');
      setUopText('');
      setSgpDate('');
      setStatusId(statuses[0]?.id ?? null);
      setCustomerText('');
      setReceiverText('');
      setComments('');
      setExtraEquipment('');
      setExtraRequirements('');
      setAccessoryIds([]);
      setVersion(undefined);
    } else if (detail) {
      setSerialNumber(detail.serialNumber);
      setModelText(detail.modelName ?? '');
      setOrderNumber(detail.orderNumber ?? '');
      setUopText(detail.uopName ?? '');
      setSgpDate(detail.sgpDate ?? '');
      setStatusId(detail.statusId);
      setCustomerText(detail.customerName ?? '');
      setReceiverText(detail.receiverName ?? '');
      setComments(detail.comments ?? '');
      setExtraEquipment(detail.extraEquipment ?? '');
      setExtraRequirements(detail.extraRequirements ?? '');
      setAccessoryIds(detail.accessories.map((a) => a.id));
      setVersion(detail.version);
    }
  }, [isCreating, detail, models, statuses]);

  if (!isCreating && !deviceId) return null;

  const handleSave = async () => {
    if (!serialNumber.trim() || !modelText.trim() || !statusId) {
      showToast('Заполните серийный номер, модель и статус.', 'warning');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        serialNumber: serialNumber.trim(),
        modelText: modelText.trim(),
        orderNumber: orderNumber.trim() || null,
        uopText: uopText.trim(),
        sgpDate: sgpDate || null,
        statusId,
        customerText: customerText.trim(),
        receiverText: receiverText.trim(),
        comments: comments.trim() || null,
        extraEquipment: extraEquipment.trim() || null,
        extraRequirements: extraRequirements.trim() || null,
        accessoryIds,
        version,
      };
      const saved = isCreating
        ? await devicesApi.create(payload)
        : await devicesApi.update(deviceId!, payload);

      showToast(isCreating ? 'Прибор добавлен.' : 'Изменения сохранены.', 'success');
      qc.invalidateQueries({ queryKey: ['devices'] });
      qc.invalidateQueries({ queryKey: ['dict'] });
      qc.invalidateQueries({ queryKey: ['device', saved.id] });
      qc.invalidateQueries({ queryKey: ['device', saved.id, 'audit'] });
      onSaved(saved);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deviceId) return;
    if (!confirm('Переместить прибор в корзину?')) return;
    try {
      await devicesApi.softDelete(deviceId);
      showToast('Прибор перемещён в корзину.', 'success');
      qc.invalidateQueries({ queryKey: ['devices'] });
      qc.invalidateQueries({ queryKey: ['dict'] });
      onDeleted();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleCreateSection = async () => {
    const name = newSectionName.trim();
    if (!name) return;
    setCreatingSection(true);
    try {
      const created = await documentsApi.createSection({
        name,
        sortOrder: (sections.length + 1) * 10,
        isActive: true,
      });
      setNewSectionName('');
      setDocCategory(created.name);
      qc.invalidateQueries({ queryKey: ['document-sections'] });
      showToast(`Раздел «${created.name}» создан.`, 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setCreatingSection(false);
    }
  };

  const handleDocUpload = async (file: File | undefined) => {
    if (!file || !deviceId) return;
    const targetCategory = docCategory || sections[0]?.name || 'Прочее';
    setDocUploading(true);
    try {
      await documentsApi.upload(deviceId, file, targetCategory, docNote.trim() || undefined);
      setDocNote('');
      showToast('Документ загружен.', 'success');
      qc.invalidateQueries({ queryKey: ['device', deviceId, 'documents'] });
      qc.invalidateQueries({ queryKey: ['device', deviceId, 'audit'] });
      qc.invalidateQueries({ queryKey: ['document-sections'] });
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setDocUploading(false);
    }
  };

  const handleDocDelete = async (docId: number) => {
    if (!confirm('Удалить документ?')) return;
    try {
      await documentsApi.remove(docId);
      showToast('Документ удалён.', 'success');
      qc.invalidateQueries({ queryKey: ['device', deviceId, 'documents'] });
      qc.invalidateQueries({ queryKey: ['device', deviceId, 'audit'] });
      qc.invalidateQueries({ queryKey: ['document-sections'] });
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const currentStatus = statuses.find((s) => s.id === statusId);

  // Group documents by section name
  const groupedDocs = new Map<string, typeof docs>();
  for (const doc of docs) {
    const list = groupedDocs.get(doc.category) ?? [];
    list.push(doc);
    groupedDocs.set(doc.category, list);
  }

  return (
    <>
      <aside
        className={`glass-panel-strong rounded-2xl shrink-0 flex flex-col overflow-hidden animate-drawer-in transition-[width] duration-300 ${
          previewDoc && tab === 'docs'
            ? 'w-[330px] xl:w-[360px]'
            : 'w-[410px] xl:w-[450px]'
        }`}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#DFDEE1] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-semibold text-base text-[#3d3f40] truncate">
                {isCreating ? 'Новый прибор' : detail?.serialNumber || 'Загрузка…'}
              </h2>
              {!isCreating && currentStatus && (
                <span
                  className="px-2 py-0.5 rounded-full text-[11px] font-medium text-white shrink-0"
                  style={{ backgroundColor: currentStatus.colorHex }}
                >
                  {currentStatus.name}
                </span>
              )}
            </div>
            {!isCreating && detail && (
              <div className="inline-flex items-center gap-1.5 mt-1 px-2 py-0.5 rounded-lg bg-[#EAEFEE] text-[11px] text-[#425a4d]">
                <span>Актуализировано: {new Date(detail.updatedAtUtc).toLocaleDateString('ru-RU')}</span>
                <span className="text-[#919598]">· v{detail.version}</span>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {!isCreating && detail && (
              <button
                type="button"
                onClick={() => setShowPassport(true)}
                title="QR-этикетка и паспорт комплектации (PDF)"
                className="px-2.5 py-1.5 rounded-xl glass-input text-[11px] font-semibold text-[#5e7e6d] hover:bg-white transition"
              >
                QR / PDF
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl hover:bg-[#EAEFEE] flex items-center justify-center text-[#5a5a5a]"
              title="Закрыть"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-tabs */}
        {!isCreating && (
          <div className="px-4 py-2 border-b border-[#DFDEE1] flex items-center gap-1 bg-[#F3F5F7]/60">
            {([
              ['card', 'Состав и данные'],
              ['docs', 'Документы'],
              ['history', 'История'],
            ] as [DrawerTab, string][]).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`flex-1 py-1.5 rounded-xl text-xs font-medium transition ${
                  tab === id
                    ? 'bg-white text-[#3d3f40] shadow-sm ring-1 ring-[#DFDEE1]'
                    : 'text-[#7d8184] hover:text-[#3d3f40]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {!isCreating && isLoading ? (
            <div className="py-10 flex justify-center">
              <GoniometerAnimation compact caption="Загрузка карточки…" />
            </div>
          ) : tab === 'card' ? (
            <>
              <section className="space-y-3">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#5e7e6d]">
                  Основная информация
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <label className="block text-xs text-[#7d8184] mb-1">Серийный номер *</label>
                    <input
                      disabled={!canEdit}
                      value={serialNumber}
                      onChange={(e) => setSerialNumber(e.target.value)}
                      placeholder="Например, PDX6-2026-010"
                      className="glass-input w-full rounded-xl px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs text-[#7d8184] mb-1">Модель *</label>
                    <SuggestInput
                      disabled={!canEdit}
                      value={modelText}
                      onChange={setModelText}
                      suggestions={models.map((m) => m.name)}
                      placeholder="Например, PowDiX 600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#7d8184] mb-1">Номер ордера</label>
                    <input
                      disabled={!canEdit}
                      value={orderNumber}
                      onChange={(e) => setOrderNumber(e.target.value)}
                      placeholder="ORD-2026-…"
                      className="glass-input w-full rounded-xl px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#7d8184] mb-1">УоП</label>
                    <SuggestInput
                      disabled={!canEdit}
                      value={uopText}
                      onChange={setUopText}
                      suggestions={uopOptions.map((u) => u.name)}
                      placeholder="Например, 001188/1"
                      className="tabular-nums"
                    />
                  </div>
                </div>
              </section>

              {/* Prominent Equipment / Contents section */}
              <section className="space-y-3 p-3.5 rounded-2xl bg-[#EAEFEE]/55 border border-[#A3BBB5]/45">
                <div className="space-y-1.5">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#425a4d]">
                    Аксессуары
                  </h3>
                  <MultiSelectTags
                    disabled={!canEdit}
                    options={accessories.map((a) => ({ id: a.id, label: a.name, sublabel: a.code }))}
                    selectedIds={accessoryIds}
                    onChange={setAccessoryIds}
                    placeholder="Добавить аксессуар"
                  />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#425a4d]">
                    Доп. комплектация
                  </h3>
                  <textarea
                    disabled={!canEdit}
                    rows={4}
                    value={extraEquipment}
                    onChange={(e) => setExtraEquipment(e.target.value)}
                    placeholder={'- USB\n- Стол\n- ИБП от 650VA\n- АРМ'}
                    className="glass-input w-full rounded-xl px-3 py-2 text-xs leading-relaxed resize-y"
                  />
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#5e7e6d]">
                  Статус и поставка
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[#7d8184] mb-1">Статус *</label>
                    <CustomSelect
                      disabled={!canEdit}
                      className="w-full"
                      value={statusId ? String(statusId) : ''}
                      onChange={(val) => setStatusId(val ? Number(val) : null)}
                      options={statuses.map((s) => ({ value: String(s.id), label: s.name, colorDot: s.colorHex }))}
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#7d8184] mb-1">Дата СГП</label>
                    <CustomDatePicker
                      disabled={!canEdit}
                      className="w-full"
                      value={sgpDate}
                      onChange={setSgpDate}
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs text-[#7d8184] mb-1">Покупатель</label>
                    <SuggestInput
                      disabled={!canEdit}
                      value={customerText}
                      onChange={setCustomerText}
                      suggestions={counterparties.map((c) => c.name)}
                      placeholder="Например, АКАДЕМФАРМ"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs text-[#7d8184] mb-1">Грузополучатель</label>
                    <SuggestInput
                      disabled={!canEdit}
                      value={receiverText}
                      onChange={setReceiverText}
                      suggestions={counterparties.map((c) => c.name)}
                      placeholder="Например, АКАДЕМФАРМ"
                    />
                  </div>
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#5e7e6d]">
                  Заметки и требования
                </h3>
                <div>
                  <label className="block text-xs text-[#7d8184] mb-1">Комментарии</label>
                  <textarea
                    disabled={!canEdit}
                    rows={2}
                    value={comments}
                    onChange={(e) => setComments(e.target.value)}
                    className="glass-input w-full rounded-xl px-3 py-2 text-sm resize-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#7d8184] mb-1">Доп. требования</label>
                  <textarea
                    disabled={!canEdit}
                    rows={2}
                    value={extraRequirements}
                    onChange={(e) => setExtraRequirements(e.target.value)}
                    className="glass-input w-full rounded-xl px-3 py-2 text-sm resize-none"
                  />
                </div>
              </section>
            </>
          ) : tab === 'docs' ? (
            <div className="space-y-4 animate-fade-up">
              {/* Admin-only quick section creator */}
              {isAdmin && (
                <div className="p-3 rounded-2xl bg-[#EAEFEE]/65 border border-[#A3BBB5]/45 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#425a4d]">
                    Создать раздел документов (админ)
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      value={newSectionName}
                      onChange={(e) => setNewSectionName(e.target.value)}
                      placeholder="Например, Акт ввода в эксплуатацию"
                      className="glass-input flex-1 rounded-xl px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={creatingSection || !newSectionName.trim()}
                      onClick={handleCreateSection}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#5e7e6d] hover:bg-[#425a4d] text-white text-xs font-semibold disabled:opacity-50"
                    >
                      <PlusIcon className="w-3.5 h-3.5" />
                      Создать
                    </button>
                  </div>
                </div>
              )}

              {/* Editor & Admin file upload */}
              {canEdit && (
                <div className="p-3.5 rounded-2xl bg-[#F3F5F7] border border-[#DFDEE1] space-y-2.5">
                  <div className="text-xs font-semibold text-[#3d3f40]">Загрузить файл в раздел</div>
                  <CustomSelect
                    compact
                    className="w-full"
                    value={docCategory}
                    onChange={setDocCategory}
                    placeholder="Выберите раздел…"
                    options={sections.map((s) => ({ value: s.name, label: s.name }))}
                  />
                  <input
                    value={docNote}
                    onChange={(e) => setDocNote(e.target.value)}
                    placeholder="Примечание к файлу (необязательно)"
                    className="glass-input w-full rounded-xl px-3 py-1.5 text-xs"
                  />
                  <input
                    ref={docRef}
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      handleDocUpload(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={docUploading}
                    onClick={() => docRef.current?.click()}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#7B9E8B] hover:bg-[#5e7e6d] text-white text-xs font-semibold transition disabled:opacity-60"
                  >
                    <UploadIcon className="w-3.5 h-3.5" />
                    {docUploading ? 'Загрузка…' : 'Выбрать файл (PDF, DOCX, XLSX, IMG, ZIP)'}
                  </button>
                </div>
              )}

              {/* Documents grouped by section */}
              <div className="space-y-3">
                {docs.length === 0 && (
                  <div className="text-center py-8 text-xs text-[#919598]">
                    В карточке прибора пока нет загруженных документов
                  </div>
                )}
                {Array.from(groupedDocs.entries()).map(([sectionName, sectionDocs]) => (
                  <div key={sectionName} className="space-y-1.5">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5e7e6d]">
                        {sectionName}
                      </span>
                      <span className="text-[10px] text-[#919598]">{sectionDocs.length}</span>
                    </div>
                    {sectionDocs.map((doc) => {
                      const isPreviewed = previewDoc?.id === doc.id;
                      return (
                        <div
                          key={doc.id}
                          onClick={() => setPreviewDoc(doc)}
                          className={`p-3 rounded-xl border flex items-center justify-between gap-3 cursor-pointer transition-all duration-150 ${
                            isPreviewed
                              ? 'bg-[#93B1A2]/20 border-[#7B9E8B] ring-1 ring-[#7B9E8B]'
                              : 'bg-white/85 border-[#DFDEE1] hover:bg-[#EAEFEE]/70 hover:border-[#A3BBB5]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#3d3f40] truncate">{doc.originalFileName}</div>
                            <div className="text-[11px] text-[#7d8184]">
                              {formatBytes(doc.sizeBytes)} · {formatDateTimeRu(doc.uploadedAtUtc)}
                              {doc.uploadedByUsername ? ` · ${doc.uploadedByUsername}` : ''}
                            </div>
                            {doc.note && <div className="text-[11px] text-[#5e7e6d] mt-0.5">{doc.note}</div>}
                          </div>
                          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => documentsApi.download(doc.id, doc.originalFileName).catch((err) => showToast(getErrorMessage(err), 'error'))}
                              className="w-7 h-7 rounded-lg hover:bg-[#EAEFEE] flex items-center justify-center text-[#5e7e6d]"
                              title="Скачать"
                            >
                              <DownloadIcon className="w-3.5 h-3.5" />
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (previewDoc?.id === doc.id) setPreviewDoc(null);
                                  handleDocDelete(doc.id);
                                }}
                                className="w-7 h-7 rounded-lg hover:bg-[#B56565]/12 flex items-center justify-center text-[#b56565]"
                                title="Удалить"
                              >
                                <TrashIcon className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-3 animate-fade-up">
              {auditItems.length === 0 ? (
                <div className="text-center py-8 text-xs text-[#919598]">История изменений пока пуста</div>
              ) : (
                <div className="relative pl-4 border-l-2 border-[#A3BBB5]/50 space-y-3">
                  {auditItems.map((log) => {
                    const rows = parseAuditDiff(log.action, log.diffJson);
                    const formatLookup = (field: string, val?: string) => {
                      if (!val || val === '—') return '—';
                      if (field === 'statusId') {
                        const found = statuses.find((s) => String(s.id) === val);
                        if (found) return found.name;
                      }
                      if (field === 'modelId') {
                        const found = models.find((m) => String(m.id) === val);
                        if (found) return found.name;
                      }
                      if (field === 'uopId') {
                        const found = uopOptions.find((u) => String(u.id) === val);
                        if (found) return found.name;
                      }
                      if (field === 'customerId' || field === 'receiverId') {
                        const found = counterparties.find((c) => String(c.id) === val);
                        if (found) return found.name;
                      }
                      return val;
                    };

                    return (
                      <div key={log.id} className="relative">
                        <span className="absolute -left-[21px] top-2 w-2.5 h-2.5 rounded-full bg-[#7B9E8B] ring-4 ring-white" />
                        <div className="p-3 rounded-xl bg-white/90 border border-[#DFDEE1] space-y-2 shadow-sm">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-[#3d3f40]">{getActionLabel(log.action)}</span>
                            <span className="text-[10px] text-[#919598] tabular-nums">{formatDateTimeRu(log.timestampUtc)}</span>
                          </div>
                          <div className="text-[11px] text-[#5e7e6d]">
                            Пользователь: <span className="font-medium text-[#3d3f40]">{log.username || 'система'}</span>
                          </div>

                          {rows.length > 0 && (
                            <div className="space-y-1 pt-1 border-t border-[#E8EAEC]">
                              {rows.map((r) => (
                                <div key={r.field} className="text-[11px] leading-snug text-[#5a5a5a]">
                                  <span className="font-medium text-[#3d3f40]">{r.label}: </span>
                                  {r.before !== undefined && r.after !== undefined ? (
                                    <span>
                                      <span className="line-through text-[#919598]">{formatLookup(r.field, r.before)}</span>
                                      <span className="mx-1 text-[#7B9E8B]">→</span>
                                      <span className="font-medium text-[#3d3f40]">{formatLookup(r.field, r.after)}</span>
                                    </span>
                                  ) : r.after !== undefined ? (
                                    <span>{formatLookup(r.field, r.after)}</span>
                                  ) : (
                                    <span className="text-[#8C4A4A]">{formatLookup(r.field, r.before)}</span>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer actions */}
        {canEdit && tab === 'card' && (
          <div className="px-5 py-3.5 border-t border-[#DFDEE1] flex items-center justify-between gap-2 bg-white/50">
            {!isCreating && deviceId ? (
              <button
                type="button"
                onClick={handleDelete}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-[#8C4A4A] hover:bg-[#B56565]/12 transition"
              >
                <TrashIcon className="w-4 h-4" />
                В архив
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-[#5a5a5a] hover:bg-[#EAEFEE] transition"
              >
                Закрыть
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#7B9E8B] text-white hover:bg-[#5e7e6d] shadow-sm transition disabled:opacity-60"
              >
                {saving ? 'Сохранение…' : 'Сохранить'}
              </button>
            </div>
          </div>
        )}
      </aside>

      {previewDoc && tab === 'docs' && (
        <PdfPreviewPane doc={previewDoc} onClose={() => setPreviewDoc(null)} />
      )}

      {showPassport && detail && (
        <PassportModal device={detail} onClose={() => setShowPassport(false)} />
      )}
    </>
  );
};
