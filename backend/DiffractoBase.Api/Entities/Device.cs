namespace DiffractoBase.Api.Entities;

public class Device
{
    public int Id { get; set; }
    public string SerialNumber { get; set; } = string.Empty;
    public string SerialNumberNormalized { get; set; } = string.Empty;

    public int ModelId { get; set; }
    public DeviceModel Model { get; set; } = null!;

    public string? OrderNumber { get; set; }

    public int? UopId { get; set; }
    public UopOption? Uop { get; set; }

    public DateOnly? SgpDate { get; set; }

    public int StatusId { get; set; }
    public DeviceStatus Status { get; set; } = null!;

    public int? CustomerId { get; set; }
    public Counterparty? Customer { get; set; }

    public int? ReceiverId { get; set; }
    public Counterparty? Receiver { get; set; }

    public string? Comments { get; set; }
    public string? ExtraEquipment { get; set; }
    public string? ExtraRequirements { get; set; }

    public int? GlbAssetId { get; set; }
    public Asset? GlbAsset { get; set; }

    public int? PosterAssetId { get; set; }
    public Asset? PosterAsset { get; set; }

    public int Version { get; set; } = 1;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? DeletedAtUtc { get; set; }

    public ICollection<DeviceAccessory> DeviceAccessories { get; set; } = [];
    public ICollection<DeviceOrder> DeviceOrders { get; set; } = [];
    public ICollection<DeviceDocument> Documents { get; set; } = [];
}
