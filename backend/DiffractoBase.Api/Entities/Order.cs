namespace DiffractoBase.Api.Entities;

public class Order
{
    public int Id { get; set; }
    public string Number { get; set; } = string.Empty;
    public string NumberNormalized { get; set; } = string.Empty;
    public int? CustomerId { get; set; }
    public Counterparty? Customer { get; set; }
    public DateOnly? OrderDate { get; set; }
    public DateOnly? PlannedShipDate { get; set; }
    public string? Status { get; set; } = "В работе";
    public string? Notes { get; set; }
    public bool IsActive { get; set; } = true;
    public int Version { get; set; } = 1;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? DeletedAtUtc { get; set; }

    public ICollection<DeviceOrder> DeviceOrders { get; set; } = [];
}

public class DeviceOrder
{
    public int DeviceId { get; set; }
    public Device Device { get; set; } = null!;
    public int OrderId { get; set; }
    public Order Order { get; set; } = null!;
}
