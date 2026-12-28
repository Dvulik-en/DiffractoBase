import { formatBytes, formatDateRu } from './format';

const ACTION_LABELS: Record<string, string> = {
  Create: 'Создание прибора',
  Update: 'Изменение данных',
  Delete: 'Перемещено в корзину',
  Restore: 'Восстановлено из корзины',
  Purge: 'Удалено навсегда',
  UploadDocument: 'Загружен документ',
  DeleteDocument: 'Удалён документ',
  Export: 'Экспорт в Excel',
  ImportExcel: 'Импорт из Excel',
};

const FIELD_LABELS: Record<string, string> = {
  serialNumber: 'Серийный номер',
  orderNumber: 'Номер ордера',
  sgpDate: 'Дата СГП',
  statusId: 'Статус',
  modelId: 'Модель',
  uopId: 'УоП',
  customerId: 'Покупатель',
  receiverId: 'Грузополучатель',
  comments: 'Комментарии',
  extraEquipment: 'Доп. комплектация',
  extraRequirements: 'Доп. требования',
  category: 'Раздел',
  originalFileName: 'Файл',
  fileName: 'Файл',
  sizeBytes: 'Размер',
};

const IGNORED_FIELDS = new Set(['id', 'version']);

export function getActionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

export interface ParsedDiffRow {
  field: string;
  label: string;
  before?: string;
  after?: string;
}

function formatValue(key: string, val: unknown): string {
  if (val === null || val === undefined || val === '') return '—';
  if (key === 'sizeBytes' && typeof val === 'number') return formatBytes(val);
  if (key === 'sgpDate' && typeof val === 'string') return formatDateRu(val);
  return String(val).replace(/\r?\n/g, ', ');
}

export function parseAuditDiff(action: string, diffJson?: string | null): ParsedDiffRow[] {
  if (!diffJson) return [];
  try {
    const parsed = JSON.parse(diffJson) as {
      before?: Record<string, unknown> | null;
      after?: Record<string, unknown> | null;
    };
    const before = parsed.before ?? null;
    const after = parsed.after ?? null;

    // Document upload / delete
    if (action === 'UploadDocument' && after) {
      return Object.entries(after)
        .filter(([k]) => !IGNORED_FIELDS.has(k))
        .map(([k, v]) => ({
          field: k,
          label: FIELD_LABELS[k] ?? k,
          after: formatValue(k, v),
        }));
    }

    if (action === 'DeleteDocument' && before) {
      return Object.entries(before)
        .filter(([k]) => !IGNORED_FIELDS.has(k))
        .map(([k, v]) => ({
          field: k,
          label: FIELD_LABELS[k] ?? k,
          before: formatValue(k, v),
        }));
    }

    // Update: show ONLY fields that actually changed
    if (before && after) {
      const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)]));
      const rows: ParsedDiffRow[] = [];
      for (const k of keys) {
        if (IGNORED_FIELDS.has(k)) continue;
        const bStr = JSON.stringify(before[k] ?? null);
        const aStr = JSON.stringify(after[k] ?? null);
        if (bStr !== aStr) {
          rows.push({
            field: k,
            label: FIELD_LABELS[k] ?? k,
            before: formatValue(k, before[k]),
            after: formatValue(k, after[k]),
          });
        }
      }
      return rows;
    }

    // Create / Restore: show non-empty fields
    if (after) {
      return Object.entries(after)
        .filter(([k, v]) => !IGNORED_FIELDS.has(k) && v !== null && v !== undefined && v !== '')
        .map(([k, v]) => ({
          field: k,
          label: FIELD_LABELS[k] ?? k,
          after: formatValue(k, v),
        }));
    }

    return [];
  } catch {
    return [];
  }
}
