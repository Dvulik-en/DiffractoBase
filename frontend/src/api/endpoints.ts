import { api } from './client';
import type {
  Accessory,
  Asset,
  AuditLog,
  AuthResponse,
  BackupRun,
  BackupSetting,
  Counterparty,
  DeviceDetail,
  DeviceDocument,
  DocumentSection,
  DeviceKpi,
  DeviceModel,
  DeviceSavePayload,
  DeviceStatus,
  DeviceSummary,
  ImportResult,
  NotificationItem,
  Order,
  PagedResult,
  UpdateBannerInfo,
  UpdateSetting,
  UopOption,
  User,
} from '../types';

export const authApi = {
  login: (username: string, password: string) =>
    api.post<AuthResponse>('/auth/login', { username, password }).then((r) => r.data),
  register: (payload: { username: string; fullName: string; email?: string; password: string }) =>
    api.post<{ message: string }>('/auth/register', payload).then((r) => r.data),
  refresh: () => api.post<AuthResponse>('/auth/refresh').then((r) => r.data),
  logout: () => api.post('/auth/logout').then((r) => r.data),
  me: () => api.get<User>('/auth/me').then((r) => r.data),
};

export const devicesApi = {
  kpi: (includeInactive = false) =>
    api.get<DeviceKpi>('/devices/kpi', { params: { includeInactive } }).then((r) => r.data),
  list: (params: Record<string, string | number | boolean | undefined>) =>
    api.get<PagedResult<DeviceSummary>>('/devices', { params }).then((r) => r.data),
  get: (id: number) => api.get<DeviceDetail>(`/devices/${id}`).then((r) => r.data),
  create: (payload: DeviceSavePayload) => api.post<DeviceDetail>('/devices', payload).then((r) => r.data),
  update: (id: number, payload: DeviceSavePayload) => api.put<DeviceDetail>(`/devices/${id}`, payload).then((r) => r.data),
  softDelete: (id: number) => api.delete(`/devices/${id}`).then((r) => r.data),
  restore: (id: number) => api.post(`/devices/${id}/restore`).then((r) => r.data),
  purge: (id: number) => api.delete(`/devices/${id}/purge`).then((r) => r.data),
  audit: (id: number) => api.get<AuditLog[]>(`/devices/${id}/audit`).then((r) => r.data),
  exportExcel: async (params: Record<string, string | number | boolean | undefined>) => {
    const res = await api.get('/devices/export', { params, responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement('a');
    a.href = url;
    const disp = res.headers['content-disposition'] as string | undefined;
    const match = disp?.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
    a.download = match ? decodeURIComponent(match[1]) : 'diffractobase_devices.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },
  importExcel: (file: File, dryRun = false) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('dryRun', String(dryRun));
    return api.post<ImportResult>('/devices/import', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then((r) => r.data);
  },
};

export const documentsApi = {
  sections: (includeInactive = false) =>
    api.get<DocumentSection[]>('/document-sections', { params: { includeInactive } }).then((r) => r.data),
  createSection: (payload: { name: string; description?: string | null; sortOrder: number; isActive: boolean }) =>
    api.post<DocumentSection>('/document-sections', payload).then((r) => r.data),
  updateSection: (id: number, payload: { name: string; description?: string | null; sortOrder: number; isActive: boolean }) =>
    api.put<DocumentSection>(`/document-sections/${id}`, payload).then((r) => r.data),
  deleteSection: (id: number) =>
    api.delete<{ message: string }>(`/document-sections/${id}`).then((r) => r.data),
  list: (deviceId: number) => api.get<DeviceDocument[]>(`/devices/${deviceId}/documents`).then((r) => r.data),
  upload: (deviceId: number, file: File, category: string, note?: string) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('category', category);
    if (note) fd.append('note', note);
    return api.post<DeviceDocument>(`/devices/${deviceId}/documents`, fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then((r) => r.data);
  },
  fetchBlob: async (docId: number) => {
    const res = await api.get(`/documents/${docId}/download`, { responseType: 'blob' });
    return res.data as Blob;
  },
  download: async (docId: number, fileName: string) => {
    const res = await api.get(`/documents/${docId}/download`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },
  remove: (docId: number) => api.delete(`/documents/${docId}`).then((r) => r.data),
};

export const notificationsApi = {
  list: () => api.get<NotificationItem[]>('/notifications').then((r) => r.data),
};

export const accessoriesApi = {
  list: (params?: { search?: string; includeInactive?: boolean; onlyDeleted?: boolean }) =>
    api.get<Accessory[]>('/accessories', { params }).then((r) => r.data),
  create: (payload: { code: string; name: string; category?: string | null; description?: string | null; isActive: boolean }) =>
    api.post<Accessory>('/accessories', payload).then((r) => r.data),
  update: (id: number, payload: { code: string; name: string; category?: string | null; description?: string | null; isActive: boolean; version?: number }) =>
    api.put<Accessory>(`/accessories/${id}`, payload).then((r) => r.data),
  softDelete: (id: number) => api.delete(`/accessories/${id}`).then((r) => r.data),
  restore: (id: number) => api.post(`/accessories/${id}/restore`).then((r) => r.data),
  purge: (id: number) => api.delete(`/accessories/${id}/purge`).then((r) => r.data),
};

export const ordersApi = {
  list: (params?: { search?: string; includeInactive?: boolean; onlyDeleted?: boolean }) =>
    api.get<Order[]>('/orders', { params }).then((r) => r.data),
  create: (payload: Partial<Order> & { number: string; isActive: boolean; deviceIds?: number[] }) =>
    api.post<Order>('/orders', payload).then((r) => r.data),
  update: (id: number, payload: Partial<Order> & { number: string; isActive: boolean; deviceIds?: number[]; version?: number }) =>
    api.put<Order>(`/orders/${id}`, payload).then((r) => r.data),
  softDelete: (id: number) => api.delete(`/orders/${id}`).then((r) => r.data),
  restore: (id: number) => api.post(`/orders/${id}/restore`).then((r) => r.data),
};

export const dictApi = {
  counterparties: (includeInactive = true, onlyUsedInActiveDevices = false) =>
    api.get<Counterparty[]>('/dictionaries/counterparties', { params: { includeInactive, onlyUsedInActiveDevices } }).then((r) => r.data),
  createCounterparty: (payload: Omit<Counterparty, 'id' | 'usageCount'>) =>
    api.post<Counterparty>('/dictionaries/counterparties', payload).then((r) => r.data),
  updateCounterparty: (id: number, payload: Omit<Counterparty, 'id' | 'usageCount'>) =>
    api.put<Counterparty>(`/dictionaries/counterparties/${id}`, payload).then((r) => r.data),

  statuses: (includeInactive = true, onlyUsedInActiveDevices = false) =>
    api.get<DeviceStatus[]>('/dictionaries/statuses', { params: { includeInactive, onlyUsedInActiveDevices } }).then((r) => r.data),
  createStatus: (payload: Omit<DeviceStatus, 'id' | 'usageCount'>) =>
    api.post<DeviceStatus>('/dictionaries/statuses', payload).then((r) => r.data),
  updateStatus: (id: number, payload: Omit<DeviceStatus, 'id' | 'usageCount'>) =>
    api.put<DeviceStatus>(`/dictionaries/statuses/${id}`, payload).then((r) => r.data),

  uop: (includeInactive = true, onlyUsedInActiveDevices = false) =>
    api.get<UopOption[]>('/dictionaries/uop', { params: { includeInactive, onlyUsedInActiveDevices } }).then((r) => r.data),
  createUop: (payload: Omit<UopOption, 'id' | 'usageCount'>) =>
    api.post<UopOption>('/dictionaries/uop', payload).then((r) => r.data),
  updateUop: (id: number, payload: Omit<UopOption, 'id' | 'usageCount'>) =>
    api.put<UopOption>(`/dictionaries/uop/${id}`, payload).then((r) => r.data),

  models: (includeInactive = true, onlyUsedInActiveDevices = false) =>
    api.get<DeviceModel[]>('/dictionaries/models', { params: { includeInactive, onlyUsedInActiveDevices } }).then((r) => r.data),
  createModel: (payload: { name: string; manufacturer?: string | null; description?: string | null; isActive: boolean }) =>
    api.post<DeviceModel>('/dictionaries/models', payload).then((r) => r.data),
  updateModel: (id: number, payload: { name: string; manufacturer?: string | null; description?: string | null; isActive: boolean }) =>
    api.put<DeviceModel>(`/dictionaries/models/${id}`, payload).then((r) => r.data),
};

export const assetsApi = {
  upload: (
    file: File,
    entityType: 'Device' | 'Accessory' | 'DeviceModel',
    entityId: number,
    kind: 'glb' | 'poster',
    setAsModelDefault = false
  ) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('entityType', entityType);
    fd.append('entityId', String(entityId));
    fd.append('kind', kind);
    fd.append('setAsModelDefault', String(setAsModelDefault));
    return api.post<Asset>('/assets/upload', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then((r) => r.data);
  },
};

export const usersApi = {
  list: () => api.get<User[]>('/users').then((r) => r.data),
  create: (payload: { username: string; fullName: string; email?: string; role: string; password: string }) =>
    api.post<User>('/users', payload).then((r) => r.data),
  update: (id: number, payload: { fullName: string; email?: string | null; role: string; isActive: boolean }) =>
    api.put<User>(`/users/${id}`, payload).then((r) => r.data),
  resetPassword: (id: number, newPassword: string) =>
    api.post(`/users/${id}/reset-password`, { newPassword }).then((r) => r.data),
  revokeSessions: (id: number) =>
    api.post(`/users/${id}/revoke-sessions`).then((r) => r.data),
  approve: (id: number, role: string) =>
    api.post<User>(`/users/${id}/approve`, { role }).then((r) => r.data),
  reject: (id: number) =>
    api.delete<{ message: string }>(`/users/${id}/reject`).then((r) => r.data),
};

export const auditApi = {
  list: (params: { entityType?: string; action?: string; search?: string; page?: number; pageSize?: number }) =>
    api.get<PagedResult<AuditLog>>('/audit', { params }).then((r) => r.data),
};

export const backupsApi = {
  settings: () => api.get<BackupSetting>('/backups/settings').then((r) => r.data),
  saveSettings: (payload: Omit<BackupSetting, 'updatedAtUtc'>) =>
    api.put<BackupSetting>('/backups/settings', payload).then((r) => r.data),
  runs: () => api.get<BackupRun[]>('/backups/runs').then((r) => r.data),
  runNow: () => api.post<BackupRun[]>('/backups/run').then((r) => r.data),
  download: async (fileName: string) => {
    const res = await api.get(`/backups/download/${encodeURIComponent(fileName)}`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },
  integrityCheck: () =>
    api.post<{ ok: boolean; messages: string[]; checkedAtUtc: string }>('/backups/integrity-check').then((r) => r.data),
  restore: (fileName: string) =>
    api.post<{ message: string; restoredFrom: string }>(`/backups/restore/${encodeURIComponent(fileName)}`).then((r) => r.data),
};

export const systemUpdateApi = {
  getBanner: () => api.get<UpdateBannerInfo>('/system/update-banner').then((r) => r.data),
  getSettings: () => api.get<UpdateSetting>('/system/update-settings').then((r) => r.data),
  saveSettings: (payload: {
    autoCheckEnabled: boolean;
    autoApplyOnPush: boolean;
    repoUrl?: string;
    repoBranch: string;
    checkIntervalHours: number;
    webhookUrl?: string | null;
  }) => api.put<UpdateSetting>('/system/update-settings', payload).then((r) => r.data),
  checkNow: () => api.post<UpdateSetting>('/system/check-update').then((r) => r.data),
  uploadUpdate: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post<UpdateSetting>('/system/upload-update', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then((r) => r.data);
  },
  cancelUpdate: () => api.post<UpdateSetting>('/system/cancel-update').then((r) => r.data),
};
