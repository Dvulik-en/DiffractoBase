namespace DiffractoBase.Api.Entities;

public class Asset
{
    public int Id { get; set; }
    public string EntityType { get; set; } = string.Empty; // Device, Accessory, DeviceModel
    public int? EntityId { get; set; }
    public string Kind { get; set; } = "glb"; // glb, poster
    public string OriginalFileName { get; set; } = string.Empty;
    public string StorageKey { get; set; } = string.Empty;
    public string ContentType { get; set; } = "model/gltf-binary";
    public string Sha256 { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    public string? CameraPresetJson { get; set; }
    public DateTime UploadedAtUtc { get; set; } = DateTime.UtcNow;
    public int? UploadedByUserId { get; set; }
}

public class AuditLog
{
    public long Id { get; set; }
    public DateTime TimestampUtc { get; set; } = DateTime.UtcNow;
    public int? UserId { get; set; }
    public string? Username { get; set; }
    public string EntityType { get; set; } = string.Empty;
    public string EntityId { get; set; } = string.Empty;
    public string Action { get; set; } = string.Empty; // Create, Update, Delete, Restore, Purge, Login, Logout, Upload, Backup, etc.
    public string? DiffJson { get; set; }
    public string? IpAddress { get; set; }
    public string? RequestId { get; set; }
}

public class BackupSetting
{
    public int Id { get; set; } = 1;
    public bool AutoBackupEnabled { get; set; } = true;
    public int IntervalHours { get; set; } = 24;
    public int RetentionDays { get; set; } = 14;
    public bool IncludeGlbAssets { get; set; } = true;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}

public class BackupRun
{
    public int Id { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string Kind { get; set; } = "database"; // database, assets
    public string Trigger { get; set; } = "scheduled"; // scheduled, manual
    public string Status { get; set; } = "success"; // success, failed
    public long SizeBytes { get; set; }
    public string? ErrorMessage { get; set; }
    public DateTime StartedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime FinishedAtUtc { get; set; } = DateTime.UtcNow;
    public int? TriggeredByUserId { get; set; }
}

public class UpdateSetting
{
    public int Id { get; set; } = 1;
    public bool AutoCheckEnabled { get; set; } = true;
    public bool AutoApplyOnPush { get; set; }
    public string RepoUrl { get; set; } = "https://github.com/Dvulik-en/DiffractoBase";
    public string RepoBranch { get; set; } = "main";
    public int CheckIntervalHours { get; set; } = 6;
    public string? WebhookUrl { get; set; }
    public string CurrentVersion { get; set; } = "1.2.0";
    public DateTime? LastCheckedAtUtc { get; set; }
    public string LastStatus { get; set; } = "Ожидание проверки";
    public string? PendingVersion { get; set; }
    public string? PendingFileName { get; set; }
    public DateTime? ScheduledApplyAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}
