export type UserRole = 'Viewer' | 'Editor' | 'Admin';

export interface User {
  id: number;
  username: string;
  fullName: string;
  email?: string | null;
  role: UserRole;
  isActive: boolean;
  pendingApproval: boolean;
  lockoutEndUtc?: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface AuthResponse {
  accessToken: string;
  expiresAtUtc: string;
  user: User;
}

export interface PagedResult<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface Asset {
  id: number;
  entityType: string;
  entityId?: number | null;
  kind: 'glb' | 'poster';
  originalFileName: string;
  url: string;
  contentType: string;
  sha256: string;
  sizeBytes: number;
  cameraPresetJson?: string | null;
  uploadedAtUtc: string;
}

export interface DeviceSummary {
  id: number;
  serialNumber: string;
  modelId: number;
  modelName: string;
  orderNumber?: string | null;
  uopId?: number | null;
  uopName?: string | null;
  sgpDate?: string | null; // YYYY-MM-DD
  statusId: number;
  statusName: string;
  statusColorHex: string;
  statusCategory: string;
  statusIsFinal: boolean;
  customerId?: number | null;
  customerName?: string | null;
  receiverId?: number | null;
  receiverName?: string | null;
  accessoriesCount: number;
  ordersCount: number;
  hasGlb: boolean;
  version: number;
  updatedAtUtc: string;
  deletedAtUtc?: string | null;
}

export interface DeviceAccessoryTag {
  id: number;
  code: string;
  name: string;
  category?: string | null;
  note?: string | null;
}

export interface DeviceOrderTag {
  id: number;
  number: string;
  status?: string | null;
}

export interface DeviceDetail {
  id: number;
  serialNumber: string;
  modelId: number;
  modelName: string;
  orderNumber?: string | null;
  uopId?: number | null;
  uopName?: string | null;
  sgpDate?: string | null;
  statusId: number;
  statusName: string;
  statusColorHex: string;
  statusCategory: string;
  statusIsFinal: boolean;
  customerId?: number | null;
  customerName?: string | null;
  receiverId?: number | null;
  receiverName?: string | null;
  comments?: string | null;
  extraEquipment?: string | null;
  extraRequirements?: string | null;
  glbAsset?: Asset | null;
  posterAsset?: Asset | null;
  effectiveGlbAsset?: Asset | null;
  effectivePosterAsset?: Asset | null;
  accessories: DeviceAccessoryTag[];
  orders: DeviceOrderTag[];
  version: number;
  createdAtUtc: string;
  updatedAtUtc: string;
  deletedAtUtc?: string | null;
}

export interface DeviceKpi {
  total: number;
  inProduction: number;
  inStock: number;
  shipped: number;
  other: number;
}

export interface DeviceSavePayload {
  serialNumber: string;
  modelId?: number | null;
  modelText?: string | null;
  orderNumber?: string | null;
  uopId?: number | null;
  uopText?: string | null;
  sgpDate?: string | null;
  statusId: number;
  customerId?: number | null;
  customerText?: string | null;
  receiverId?: number | null;
  receiverText?: string | null;
  comments?: string | null;
  extraEquipment?: string | null;
  extraRequirements?: string | null;
  accessoryIds?: number[];
  orderIds?: number[];
  version?: number;
}

export interface Accessory {
  id: number;
  code: string;
  name: string;
  category?: string | null;
  description?: string | null;
  isActive: boolean;
  usageCount: number;
  glbAsset?: Asset | null;
  posterAsset?: Asset | null;
  version: number;
  updatedAtUtc: string;
  deletedAtUtc?: string | null;
}

export interface Order {
  id: number;
  number: string;
  customerId?: number | null;
  customerName?: string | null;
  orderDate?: string | null;
  plannedShipDate?: string | null;
  status?: string | null;
  notes?: string | null;
  isActive: boolean;
  devicesCount: number;
  deviceIds: number[];
  version: number;
  updatedAtUtc: string;
  deletedAtUtc?: string | null;
}

export interface Counterparty {
  id: number;
  name: string;
  taxId?: string | null;
  city?: string | null;
  address?: string | null;
  contacts?: string | null;
  type: 'Customer' | 'Receiver' | 'Both' | string;
  isActive: boolean;
  usageCount: number;
}

export interface DeviceStatus {
  id: number;
  name: string;
  colorHex: string;
  category: 'Production' | 'Stock' | 'Shipped' | 'Other' | string;
  sortOrder: number;
  isFinal: boolean;
  isActive: boolean;
  usageCount: number;
}

export interface UopOption {
  id: number;
  name: string;
  description?: string | null;
  isActive: boolean;
  usageCount: number;
}

export interface DeviceModel {
  id: number;
  name: string;
  manufacturer?: string | null;
  description?: string | null;
  defaultGlbAsset?: Asset | null;
  defaultPosterAsset?: Asset | null;
  isActive: boolean;
  usageCount: number;
}

export interface AuditLog {
  id: number;
  timestampUtc: string;
  userId?: number | null;
  username?: string | null;
  entityType: string;
  entityId: string;
  action: string;
  diffJson?: string | null;
  ipAddress?: string | null;
  requestId?: string | null;
}

export interface BackupSetting {
  autoBackupEnabled: boolean;
  intervalHours: number;
  retentionDays: number;
  includeGlbAssets: boolean;
  updatedAtUtc: string;
}

export interface BackupRun {
  id: number;
  fileName: string;
  kind: 'database' | 'assets' | string;
  trigger: 'scheduled' | 'manual' | string;
  status: 'success' | 'failed' | string;
  sizeBytes: number;
  errorMessage?: string | null;
  startedAtUtc: string;
  finishedAtUtc: string;
  triggeredByUserId?: number | null;
  fileExists: boolean;
}

export interface DocumentSection {
  id: number;
  name: string;
  description?: string | null;
  sortOrder: number;
  isActive: boolean;
  documentsCount: number;
}

export interface DeviceDocument {
  id: number;
  deviceId: number;
  category: string;
  originalFileName: string;
  contentType: string;
  sizeBytes: number;
  note?: string | null;
  uploadedByUsername?: string | null;
  uploadedAtUtc: string;
}

export interface NotificationItem {
  id: string;
  severity: 'warning' | 'error' | 'info' | string;
  title: string;
  message: string;
  targetTab: 'devices' | 'accessories' | 'dictionaries' | 'users' | 'audit' | 'trash' | 'settings';
  timestampUtc: string;
}

export interface ImportResult {
  dryRun: boolean;
  totalRows: number;
  created: number;
  updated: number;
  skipped: number;
  errors: string[];
}

export interface UpdateSetting {
  autoCheckEnabled: boolean;
  autoApplyOnPush: boolean;
  repoUrl: string;
  repoBranch: string;
  checkIntervalHours: number;
  webhookUrl?: string | null;
  currentVersion: string;
  lastCheckedAtUtc?: string | null;
  lastStatus: string;
  pendingVersion?: string | null;
  pendingFileName?: string | null;
  scheduledApplyAtUtc?: string | null;
  updatedAtUtc: string;
}

export interface UpdateBannerInfo {
  isPending: boolean;
  currentVersion: string;
  pendingVersion?: string | null;
  scheduledApplyAtUtc?: string | null;
  secondsRemaining: number;
}
