export function formatDateRu(isoDate?: string | null): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('T')[0].split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

export function formatDateTimeRu(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 Б';
  const units = ['Б', 'КБ', 'МБ', 'ГБ'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function getRoleLabel(role: string): string {
  switch (role) {
    case 'Admin':
      return 'Администратор';
    case 'Editor':
      return 'Редактор';
    case 'Viewer':
    default:
      return 'Просмотр';
  }
}

export function getErrorMessage(err: unknown, fallback = 'Произошла ошибка при обращении к серверу.'): string {
  if (err && typeof err === 'object') {
    const anyErr = err as { response?: { data?: { message?: string }; status?: number }; message?: string };
    if (anyErr.response?.data?.message) return anyErr.response.data.message;
    if (anyErr.response?.status === 409) return 'Конфликт версий: запись была изменена другим пользователем.';
    if (anyErr.response?.status === 403) return 'Недостаточно прав для выполнения действия.';
    if (anyErr.message) return anyErr.message;
  }
  return fallback;
}
