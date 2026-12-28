namespace DiffractoBase.Api.Entities;

public class Accessory
{
    public int Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string CodeNormalized { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Category { get; set; }
    public string? Description { get; set; }
    public bool IsActive { get; set; } = true;

    public int? GlbAssetId { get; set; }
    public Asset? GlbAsset { get; set; }

    public int? PosterAssetId { get; set; }
    public Asset? PosterAsset { get; set; }

    public int Version { get; set; } = 1;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? DeletedAtUtc { get; set; }

    public ICollection<DeviceAccessory> DeviceAccessories { get; set; } = [];
}

public class DeviceAccessory
{
    public int DeviceId { get; set; }
    public Device Device { get; set; } = null!;
    public int AccessoryId { get; set; }
    public Accessory Accessory { get; set; } = null!;
    public string? Note { get; set; }
}
