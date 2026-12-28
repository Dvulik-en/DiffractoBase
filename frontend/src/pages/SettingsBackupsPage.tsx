import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { backupsApi, documentsApi, systemUpdateApi } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatDateTimeRu, getErrorMessage, getRoleLabel } from '../utils/format';
import { DownloadIcon, PlusIcon, RefreshIcon, UploadIcon } from '../components/ui/Icons';

export const SettingsBackupsPage: React.FC = () => {
  const { user, isAdmin } = useAuth();
  const { showToast } = useToast();
  const qc = useQueryClient();

  const { data: settings } = useQuery({ queryKey: ['backups', 'settings'], queryFn: () => backupsApi.settings(), enabled: isAdmin });
  const { data: runs = [] } = useQuery({ queryKey: ['backups', 'runs'], queryFn: () => backupsApi.runs(), enabled: isAdmin });
  const { data: updateCfg } = useQuery({ queryKey: ['system', 'update-settings'], queryFn: () => systemUpdateApi.getSettings(), enabled: isAdmin });
  const { data: docSections = [] } = useQuery({ queryKey: ['document-sections', 'all'], queryFn: () => documentsApi.sections(true), enabled: isAdmin });
  const [newSectionName, setNewSectionName] = useState('');
  const [newSectionDesc, setNewSectionDesc] = useState('');

  const [autoEnabled, setAutoEnabled] = useState(true);
  const [intervalHours, setIntervalHours] = useState(24);
  const [retentionDays, setRetentionDays] = useState(14);
  const [running, setRunning] = useState(false);
  const [checking, setChecking] = useState(false);
  const [integrityStatus, setIntegrityStatus] = useState<{ ok: boolean; messages: string[]; checkedAtUtc: string } | null>(null);
  const [inlineSecondsLeft, setInlineSecondsLeft] = useState<number>(0);

  // CI/CD auto-update state
  const [ciAutoCheck, setCiAutoCheck] = useState(true);
  const [ciAutoApply, setCiAutoApply] = useState(false);
  const [ciRepoUrl, setCiRepoUrl] = useState('https://github.com/Dvulik-en/DiffractoBase');
  const [ciBranch, setCiBranch] = useState('main');
  const [ciInterval, setCiInterval] = useState(6);
  const [ciWebhook, setCiWebhook] = useState('');
  const [ciChecking, setCiChecking] = useState(false);
  const [uploadingUpdate, setUploadingUpdate] = useState(false);
  const updateZipRef = useRef<HTMLInputElement>(null);

  const handleUpdateZipUpload = async (file?: File) => {
    if (!file) return;
    if (!confirm(`Загрузить архив «${file.name}»? После проверки и бэкапа БД через 1 минуту начнётся обновление и перезапуск сервиса.`)) return;
    setUploadingUpdate(true);
    try {
      const res = await systemUpdateApi.uploadUpdate(file);
      qc.invalidateQueries({ queryKey: ['system'] });
      qc.invalidateQueries({ queryKey: ['backups', 'runs'] });
      showToast(res.lastStatus, 'warning');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setUploadingUpdate(false);
    }
  };

  useEffect(() => {
    if (updateCfg) {
      setCiAutoCheck(updateCfg.autoCheckEnabled);
      setCiAutoApply(updateCfg.autoApplyOnPush);
      setCiRepoUrl(updateCfg.repoUrl || 'https://github.com/Dvulik-en/DiffractoBase');
      setCiBranch(updateCfg.repoBranch);
      setCiInterval(updateCfg.checkIntervalHours);
      setCiWebhook(updateCfg.webhookUrl ?? '');
    }
  }, [updateCfg]);

  useEffect(() => {
    if (settings) {
      setAutoEnabled(settings.autoBackupEnabled);
      setIntervalHours(settings.intervalHours);
      setRetentionDays(settings.retentionDays);
    }
  }, [settings]);

  useEffect(() => {
    if (!updateCfg?.scheduledApplyAtUtc) {
      setInlineSecondsLeft(0);
      return;
    }
    const targetMs = new Date(updateCfg.scheduledApplyAtUtc).getTime();
    const tick = () => setInlineSecondsLeft(Math.max(0, Math.ceil((targetMs - Date.now()) / 1000)));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [updateCfg?.scheduledApplyAtUtc]);

  const handleSave = async () => {
    try {
      await backupsApi.saveSettings({
        autoBackupEnabled: autoEnabled,
        intervalHours,
        retentionDays,
        includeGlbAssets: false,
      });
      qc.invalidateQueries({ queryKey: ['backups', 'settings'] });
      showToast('Настройки бэкапов сохранены.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleRunNow = async () => {
    setRunning(true);
    try {
      await backupsApi.runNow();
      qc.invalidateQueries({ queryKey: ['backups', 'runs'] });
      showToast('Резервная копия создана (VACUUM INTO).', 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setRunning(false);
    }
  };

  const handleIntegrityCheck = async () => {
    setChecking(true);
    try {
      const res = await backupsApi.integrityCheck();
      setIntegrityStatus(res);
      showToast(res.ok ? 'Целостность SQLite подтверждена (ok).' : 'Обнаружены проблемы целостности БД!', res.ok ? 'success' : 'error');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setChecking(false);
    }
  };

  const handleRestore = async (fileName: string) => {
    if (!confirm(`Восстановить базу данных из ${fileName}? Перед восстановлением будет создана страховочная копия текущей БД.`)) return;
    try {
      const res = await backupsApi.restore(fileName);
      showToast(res.message, 'success');
      qc.invalidateQueries();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  return (
    <div className="flex-1 flex flex-col gap-4 min-w-0 min-h-0 overflow-y-auto pr-1">
      <div className="glass-panel-strong rounded-2xl p-5 space-y-2">
        <h2 className="text-base font-semibold text-[#222926]">Профиль и система</h2>
        <div className="text-sm text-[#3F4A45]">
          Текущий пользователь: <span className="font-medium">{user?.fullName}</span> ({user?.username}) · Роль:{' '}
          <span className="font-medium text-[#455C4F]">{getRoleLabel(user?.role ?? '')}</span>
        </div>
      </div>

      {isAdmin && (
        <>
          {/* CI/CD Auto-Update card */}
          <div className="glass-panel-strong rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-[#3d3f40]">Автообновление (CI/CD)</h2>
                <p className="text-xs text-[#7d8184]">
                  Версия: <span className="font-mono font-semibold text-[#5e7e6d]">v{updateCfg?.currentVersion ?? '1.0.0'}</span>
                  {' · '}Статус: {updateCfg?.lastStatus ?? '—'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={updateZipRef}
                  type="file"
                  accept=".zip"
                  className="hidden"
                  onChange={(e) => {
                    handleUpdateZipUpload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={uploadingUpdate}
                  onClick={() => updateZipRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#7B9E8B] hover:bg-[#5e7e6d] text-white text-xs font-semibold shadow-sm disabled:opacity-60"
                >
                  <UploadIcon className="w-4 h-4" />
                  {uploadingUpdate ? 'Загрузка архива…' : 'Загрузить обновление (.zip)'}
                </button>
                <button
                  type="button"
                  disabled={ciChecking}
                  onClick={async () => {
                    setCiChecking(true);
                    try {
                      const res = await systemUpdateApi.checkNow();
                      qc.invalidateQueries({ queryKey: ['system', 'update-settings'] });
                      showToast(res.lastStatus, 'info');
                    } catch (err) {
                      showToast(getErrorMessage(err), 'error');
                    } finally {
                      setCiChecking(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl glass-input text-xs font-semibold text-[#3d3f40] hover:bg-white disabled:opacity-60"
                >
                  <RefreshIcon className={`w-4 h-4 text-[#7B9E8B] ${ciChecking ? 'animate-spin' : ''}`} />
                  {ciChecking ? 'Проверка…' : 'Проверить обновления'}
                </button>
              </div>
            </div>

            {updateCfg?.scheduledApplyAtUtc && (
              <div className="rounded-xl px-4 py-3 bg-[#fff8e6] border border-[#d6b25e] text-xs text-[#6a4f13] flex flex-wrap items-center justify-between gap-2">
                <span>
                  Запланировано обновление <strong>{updateCfg.pendingVersion}</strong> ({updateCfg.pendingFileName}).{' '}
                  {inlineSecondsLeft > 0 ? (
                    <>
                      Перезапуск через <strong className="tabular-nums">{inlineSecondsLeft} сек.</strong>{' '}
                      (в {new Date(updateCfg.scheduledApplyAtUtc).toLocaleTimeString('ru-RU')})
                    </>
                  ) : (
                    <strong>Время вышло — выполняется обновление и перезапуск…</strong>
                  )}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await systemUpdateApi.cancelUpdate();
                      qc.invalidateQueries({ queryKey: ['system'] });
                      showToast('Обновление отменено.', 'info');
                    } catch (err) {
                      showToast(getErrorMessage(err), 'error');
                    }
                  }}
                  className="px-3 py-1 rounded-lg bg-white border border-[#d6b25e] font-semibold hover:bg-[#fef3d6]"
                >
                  Отменить
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
              <label className="flex items-center gap-2 text-sm text-[#3d3f40]">
                <input type="checkbox" checked={ciAutoCheck} onChange={(e) => setCiAutoCheck(e.target.checked)} className="accent-[#7B9E8B]" />
                Автопроверка обновлений
              </label>
              <label className="flex items-center gap-2 text-sm text-[#3d3f40] md:col-span-2">
                <input type="checkbox" checked={ciAutoApply} onChange={(e) => setCiAutoApply(e.target.checked)} className="accent-[#7B9E8B]" />
                Автообновление при push в ветку (через webhook)
              </label>
              <div className="md:col-span-3">
                <label className="block text-xs text-[#7d8184] mb-1">Репозиторий GitHub</label>
                <input
                  value={ciRepoUrl}
                  onChange={(e) => setCiRepoUrl(e.target.value)}
                  placeholder="https://github.com/Dvulik-en/DiffractoBase"
                  className="glass-input w-full rounded-xl px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[#7d8184] mb-1">Ветка репозитория</label>
                <input value={ciBranch} onChange={(e) => setCiBranch(e.target.value)} placeholder="main" className="glass-input w-full rounded-xl px-3 py-2 text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs text-[#7d8184] mb-1">Интервал проверки (часов)</label>
                <input type="number" min={1} max={168} value={ciInterval} onChange={(e) => setCiInterval(Number(e.target.value))} className="glass-input w-full rounded-xl px-3 py-2 text-sm" />
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await systemUpdateApi.saveSettings({
                        autoCheckEnabled: ciAutoCheck,
                        autoApplyOnPush: ciAutoApply,
                        repoUrl: ciRepoUrl.trim() || 'https://github.com/Dvulik-en/DiffractoBase',
                        repoBranch: ciBranch.trim() || 'main',
                        checkIntervalHours: ciInterval,
                        webhookUrl: ciWebhook.trim() || null,
                      });
                      qc.invalidateQueries({ queryKey: ['system', 'update-settings'] });
                      showToast('Настройки CI/CD сохранены.', 'success');
                    } catch (err) {
                      showToast(getErrorMessage(err), 'error');
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-[#7B9E8B] hover:bg-[#5e7e6d] text-white text-xs font-semibold shadow-sm"
                >
                  Сохранить CI/CD
                </button>
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs text-[#7d8184] mb-1">Webhook URL для автодеплоя (GitHub Actions / GitLab / Watchtower / Portainer)</label>
                <input
                  value={ciWebhook}
                  onChange={(e) => setCiWebhook(e.target.value)}
                  placeholder="https://server.local/api/webhooks/deploy"
                  className="glass-input w-full rounded-xl px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>
            {updateCfg?.lastCheckedAtUtc && (
              <div className="text-[11px] text-[#7d8184]">
                Последняя проверка: {formatDateTimeRu(updateCfg.lastCheckedAtUtc)}
              </div>
            )}
          </div>

          {/* Admin-managed document sections */}
          <div className="glass-panel-strong rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#3d3f40]">Разделы документов для приборов</h2>
              <p className="text-xs text-[#7d8184]">Администратор создаёт и архивирует разделы; редакторы и админы загружают в них файлы внутри карточек приборов</p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                value={newSectionName}
                onChange={(e) => setNewSectionName(e.target.value)}
                placeholder="Название нового раздела…"
                className="glass-input rounded-xl px-3 py-1.5 text-sm flex-1 min-w-[200px]"
              />
              <input
                value={newSectionDesc}
                onChange={(e) => setNewSectionDesc(e.target.value)}
                placeholder="Описание (необязательно)"
                className="glass-input rounded-xl px-3 py-1.5 text-sm w-56"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!newSectionName.trim()) return;
                  try {
                    await documentsApi.createSection({
                      name: newSectionName.trim(),
                      description: newSectionDesc.trim() || null,
                      sortOrder: (docSections.length + 1) * 10,
                      isActive: true,
                    });
                    setNewSectionName('');
                    setNewSectionDesc('');
                    qc.invalidateQueries({ queryKey: ['document-sections'] });
                    showToast('Раздел документов создан.', 'success');
                  } catch (err) {
                    showToast(getErrorMessage(err), 'error');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#7B9E8B] hover:bg-[#5e7e6d] text-white text-xs font-semibold"
              >
                <PlusIcon className="w-4 h-4" /> Создать раздел
              </button>
            </div>
            <div className="divide-y divide-[#E8EAEC] rounded-xl border border-[#DFDEE1] bg-white/70 overflow-hidden">
              {docSections.map((ds) => (
                <div key={ds.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="font-semibold text-[#3d3f40]">{ds.name}</span>
                    <span className="text-[#7d8184] ml-2">({ds.documentsCount} файлов)</span>
                    {ds.description && <div className="text-[11px] text-[#7d8184]">{ds.description}</div>}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] ${ds.isActive ? 'bg-[#93B1A2]/25 text-[#3d3f40]' : 'bg-gray-200 text-gray-600'}`}>
                      {ds.isActive ? 'Активен' : 'Архив'}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await documentsApi.updateSection(ds.id, { name: ds.name, description: ds.description, sortOrder: ds.sortOrder, isActive: !ds.isActive });
                          qc.invalidateQueries({ queryKey: ['document-sections'] });
                          showToast('Статус раздела обновлён.', 'success');
                        } catch (err) {
                          showToast(getErrorMessage(err), 'error');
                        }
                      }}
                      className="text-[#5e7e6d] hover:underline font-medium"
                    >
                      {ds.isActive ? 'В архив' : 'Восстановить'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="glass-panel-strong rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-[#3d3f40]">Автоматические бэкапы базы данных</h2>
                <p className="text-xs text-[#7d8184]">Горячее копирование базы данных и проверка целостности</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  disabled={checking}
                  onClick={handleIntegrityCheck}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-input text-xs font-semibold text-[#3d3f40] hover:bg-white disabled:opacity-60"
                >
                  {checking ? 'Проверка…' : 'Проверить целостность'}
                </button>
                <button
                  disabled={running}
                  onClick={handleRunNow}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#7B9E8B] hover:bg-[#5e7e6d] text-white text-xs font-semibold shadow-sm disabled:opacity-60"
                >
                  <RefreshIcon className={`w-4 h-4 ${running ? 'animate-spin' : ''}`} />
                  {running ? 'Создание…' : 'Запустить бэкап'}
                </button>
              </div>
            </div>

            {integrityStatus && (
              <div className={`rounded-xl px-3.5 py-2.5 text-xs border ${integrityStatus.ok ? 'bg-[#EAEFEE] border-[#93B1A2]/50 text-[#425a4d]' : 'bg-[#fff5f5] border-[#b56565]/40 text-[#7A3535]'}`}>
                <strong>PRAGMA integrity_check:</strong> {integrityStatus.messages.join('; ')} · {formatDateTimeRu(integrityStatus.checkedAtUtc)}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              <label className="flex items-center gap-2 text-sm text-[#3d3f40] md:col-span-3">
                <input type="checkbox" checked={autoEnabled} onChange={(e) => setAutoEnabled(e.target.checked)} className="accent-[#7B9E8B]" />
                Включить автобэкап
              </label>
              <div>
                <label className="block text-xs text-[#6B7670] mb-1">Интервал (часов)</label>
                <input type="number" min={1} max={720} value={intervalHours} onChange={(e) => setIntervalHours(Number(e.target.value))} className="glass-input w-full rounded-xl px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs text-[#6B7670] mb-1">Хранение (дней)</label>
                <input type="number" min={1} max={365} value={retentionDays} onChange={(e) => setRetentionDays(Number(e.target.value))} className="glass-input w-full rounded-xl px-3 py-2 text-sm" />
              </div>
              <div className="flex items-end">
                <button onClick={handleSave} className="px-4 py-2 rounded-xl glass-input text-xs font-semibold text-[#36473E] hover:bg-white">
                  Сохранить настройки
                </button>
              </div>
            </div>
          </div>

          <div className="glass-panel-strong rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#6F8F7D]/18 font-semibold text-sm text-[#222926]">
              История последних резервных копий
            </div>
            <table className="w-full text-xs border-collapse">
              <thead className="bg-[#f1f5f3]/95 border-b border-[#6F8F7D]/15 text-left text-[11px] uppercase tracking-wider text-[#577363]">
                <tr>
                  <th className="py-2.5 px-4">Файл</th>
                  <th className="py-2.5 px-3">Тип</th>
                  <th className="py-2.5 px-3">Запуск</th>
                  <th className="py-2.5 px-3">Размер</th>
                  <th className="py-2.5 px-3">Статус</th>
                  <th className="py-2.5 px-4 text-right">Скачать</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#6F8F7D]/10">
                {runs.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 px-4 font-mono text-[#3d3f40]">
                      <div>{r.fileName}</div>
                      {r.errorMessage && (
                        <div className="font-sans text-[11px] text-[#7d8184] mt-0.5">{r.errorMessage}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-[#7d8184]">
                      {r.kind === 'database'
                        ? r.fileName.startsWith('postgres_')
                          ? 'PostgreSQL'
                          : 'SQLite'
                        : 'Файлы'}
                    </td>
                    <td className="py-2.5 px-3 text-[#5a5a5a]">{formatDateTimeRu(r.finishedAtUtc)} ({r.trigger})</td>
                    <td className="py-2.5 px-3 tabular-nums">{r.sizeBytes > 0 ? formatBytes(r.sizeBytes) : '—'}</td>
                    <td className="py-2.5 px-3">
                      <span className={`px-2 py-0.5 rounded-full ${r.status === 'success' ? 'bg-[#93B1A2]/25 text-[#3d3f40]' : 'bg-[#B56565]/18 text-[#7A3535]'}`}>
                        {r.status === 'success' ? 'Успешно' : 'Ошибка'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right space-x-3">
                      {r.fileExists && r.status === 'success' && r.kind === 'database' && (
                        <button
                          onClick={() => handleRestore(r.fileName)}
                          className="text-[#8C6D3F] hover:underline font-medium"
                        >
                          Восстановить
                        </button>
                      )}
                      {r.fileExists && r.status === 'success' && (
                        <button
                          onClick={() => backupsApi.download(r.fileName).catch((err) => showToast(getErrorMessage(err), 'error'))}
                          className="inline-flex items-center gap-1 text-[#5e7e6d] hover:underline font-medium"
                        >
                          <DownloadIcon className="w-3.5 h-3.5" /> Скачать
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
