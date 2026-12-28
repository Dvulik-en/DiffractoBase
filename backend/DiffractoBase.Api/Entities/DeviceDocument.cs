namespace DiffractoBase.Api.Entities;

public static class DocumentCategories
{
    public const string TestProtocol = "Протокол испытаний";
    public const string VerificationAct = "Акт поверки";
    public const string Certificate = "Сертификат";
    public const string Upd = "УПД";
    public const string Passports = "Паспорта и инструкции";
    public const string Other = "Прочее";

    public static readonly string[] All = [TestProtocol, VerificationAct, Certificate, Upd, Passports, Other];
}

public class DocumentSection
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string NameNormalized { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int SortOrder { get; set; } = 100;
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

public class DeviceDocument
{
    public int Id { get; set; }
    public int DeviceId { get; set; }
    public Device Device { get; set; } = null!;
    public string Category { get; set; } = DocumentCategories.Other;
    public string OriginalFileName { get; set; } = string.Empty;
    public string StorageKey { get; set; } = string.Empty;
    public string ContentType { get; set; } = "application/octet-stream";
    public long SizeBytes { get; set; }
    public string? Note { get; set; }
    public int? UploadedByUserId { get; set; }
    public string? UploadedByUsername { get; set; }
    public DateTime UploadedAtUtc { get; set; } = DateTime.UtcNow;
}
