namespace DiffractoBase.Api.Dtos;

public record AccessoryDto(
    int Id,
    string Code,
    string Name,
    string? Category,
    string? Description,
    bool IsActive,
    int UsageCount,
    AssetDto? GlbAsset,
    AssetDto? PosterAsset,
    int Version,
    DateTime UpdatedAtUtc,
    DateTime? DeletedAtUtc
);

public record AccessorySaveRequest(
    string Code,
    string Name,
    string? Category,
    string? Description,
    bool IsActive,
    int? Version
);

public record OrderDto(
    int Id,
    string Number,
    int? CustomerId,
    string? CustomerName,
    string? OrderDate,
    string? PlannedShipDate,
    string? Status,
    string? Notes,
    bool IsActive,
    int DevicesCount,
    IReadOnlyList<int> DeviceIds,
    int Version,
    DateTime UpdatedAtUtc,
    DateTime? DeletedAtUtc
);

public record OrderSaveRequest(
    string Number,
    int? CustomerId,
    string? OrderDate,
    string? PlannedShipDate,
    string? Status,
    string? Notes,
    bool IsActive,
    IReadOnlyList<int>? DeviceIds,
    int? Version
);

public record CounterpartyDto(
    int Id,
    string Name,
    string? TaxId,
    string? City,
    string? Address,
    string? Contacts,
    string Type,
    bool IsActive,
    int UsageCount
);

public record CounterpartySaveRequest(
    string Name,
    string? TaxId,
    string? City,
    string? Address,
    string? Contacts,
    string Type,
    bool IsActive
);

public record DeviceStatusDto(
    int Id,
    string Name,
    string ColorHex,
    string Category,
    int SortOrder,
    bool IsFinal,
    bool IsActive,
    int UsageCount
);

public record DeviceStatusSaveRequest(
    string Name,
    string ColorHex,
    string Category,
    int SortOrder,
    bool IsFinal,
    bool IsActive
);

public record UopOptionDto(
    int Id,
    string Name,
    string? Description,
    bool IsActive,
    int UsageCount
);

public record UopOptionSaveRequest(
    string Name,
    string? Description,
    bool IsActive
);

public record DeviceModelDto(
    int Id,
    string Name,
    string? Manufacturer,
    string? Description,
    AssetDto? DefaultGlbAsset,
    AssetDto? DefaultPosterAsset,
    bool IsActive,
    int UsageCount
);

public record DeviceModelSaveRequest(
    string Name,
    string? Manufacturer,
    string? Description,
    bool IsActive
);

public record AuditLogDto(
    long Id,
    DateTime TimestampUtc,
    int? UserId,
    string? Username,
    string EntityType,
    string EntityId,
    string Action,
    string? DiffJson,
    string? IpAddress,
    string? RequestId
);

public record BackupSettingDto(
    bool AutoBackupEnabled,
    int IntervalHours,
    int RetentionDays,
    bool IncludeGlbAssets,
    DateTime UpdatedAtUtc
);

public record BackupSettingSaveRequest(
    bool AutoBackupEnabled,
    int IntervalHours,
    int RetentionDays,
    bool IncludeGlbAssets
);

public record BackupRunDto(
    int Id,
    string FileName,
    string Kind,
    string Trigger,
    string Status,
    long SizeBytes,
    string? ErrorMessage,
    DateTime StartedAtUtc,
    DateTime FinishedAtUtc,
    int? TriggeredByUserId,
    bool FileExists
);
