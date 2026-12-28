import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { systemUpdateApi } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../utils/format';

export const UpdateBanner: React.FC = () => {
  const { user, isAdmin } = useAuth();
  const { showToast } = useToast();
  const qc = useQueryClient();
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [restarting, setRestarting] = useState(false);

  const { data: banner } = useQuery({
    queryKey: ['system', 'update-banner'],
    queryFn: () => systemUpdateApi.getBanner(),
    enabled: !!user,
    refetchInterval: 10_000,
  });

  useEffect(() => {
    if (!banner?.isPending || !banner.scheduledApplyAtUtc) {
      setSecondsLeft(0);
      setRestarting(false);
      return;
    }

    const targetMs = new Date(banner.scheduledApplyAtUtc).getTime();
    const tick = () => {
      const diff = Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
      setSecondsLeft(diff);
      if (diff === 0) setRestarting(true);
    };

    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [banner?.isPending, banner?.scheduledApplyAtUtc]);

  // Poll /api/health & update-banner while restarting; reload once down->up OR once pending clears
  useEffect(() => {
    if (!restarting) return;
    let sawDown = false;
    let ticks = 0;
    const poll = window.setInterval(async () => {
      ticks++;
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        if (!res.ok) {
          sawDown = true;
          return;
        }
        if (sawDown) {
          window.clearInterval(poll);
          window.location.reload();
          return;
        }
        // Fallback: if watcher finished fast between polls and cleared pending state, reload!
        if (ticks >= 3) {
          const b = await systemUpdateApi.getBanner().catch(() => null);
          if (b && !b.isPending) {
            window.clearInterval(poll);
            window.location.reload();
          }
        }
      } catch {
        sawDown = true;
      }
    }, 2500);
    return () => window.clearInterval(poll);
  }, [restarting]);

  if (!banner?.isPending) return null;

  const handleCancel = async () => {
    try {
      await systemUpdateApi.cancelUpdate();
      qc.invalidateQueries({ queryKey: ['system'] });
      showToast('Запланированное обновление отменено.', 'info');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  return (
    <div className="shrink-0 rounded-2xl px-4 py-2.5 bg-[#fff8e6] border border-[#d6b25e] text-[#6a4f13] shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs animate-pop-in">
      <div className="flex items-center gap-2.5">
        <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#c9972c] animate-pulse shrink-0" />
        {restarting ? (
          <span className="font-semibold">
            Выполняется обновление системы ({banner.pendingVersion || 'новый релиз'}) и перезапуск сервиса… Страница обновится автоматически.
          </span>
        ) : (
          <span>
            <strong>Внимание!</strong> Через{' '}
            <strong className="tabular-nums text-sm">{secondsLeft} сек.</strong> будет произведено обновление системы
            {banner.pendingVersion ? ` (${banner.pendingVersion})` : ''} и перезапуск сервиса. Сохраните несохранённые изменения.
          </span>
        )}
      </div>

      {isAdmin && !restarting && (
        <button
          type="button"
          onClick={handleCancel}
          className="px-3 py-1 rounded-lg bg-white border border-[#d6b25e] text-[#6a4f13] font-semibold hover:bg-[#fef3d6] transition"
        >
          Отменить
        </button>
      )}
    </div>
  );
};
