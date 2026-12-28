namespace DiffractoBase.Api.Entities;

public static class CounterpartyTypes
{
    public const string Customer = "Customer";
    public const string Receiver = "Receiver";
    public const string Both = "Both";
}

public class Counterparty
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string NameNormalized { get; set; } = string.Empty;
    public string? TaxId { get; set; }
    public string? City { get; set; }
    public string? Address { get; set; }
    public string? Contacts { get; set; }
    public string Type { get; set; } = CounterpartyTypes.Both;
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}

public class DeviceStatus
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string NameNormalized { get; set; } = string.Empty;
    public string ColorHex { get; set; } = "#6F8F7D";
    public string Category { get; set; } = "Other"; // Production, Stock, Shipped, Other
    public int SortOrder { get; set; }
    public bool IsFinal { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}

public class UopOption
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string NameNormalized { get; set; } = string.Empty;
    public string? Description { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}

public class DeviceModel
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string NameNormalized { get; set; } = string.Empty;
    public string? Manufacturer { get; set; } = "Advin";
    public string? Description { get; set; }
    public int? DefaultGlbAssetId { get; set; }
    public Asset? DefaultGlbAsset { get; set; }
    public int? DefaultPosterAssetId { get; set; }
    public Asset? DefaultPosterAsset { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}
