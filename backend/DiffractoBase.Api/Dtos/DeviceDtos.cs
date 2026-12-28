namespace DiffractoBase.Api.Dtos;

public record DeviceSummaryDto(
    int Id,
    string SerialNumber,
    int ModelId,
    string ModelName,
    string? OrderNumber,
    int? UopId,
    string? UopName,
    string? SgpDate,
    int StatusId,
    string StatusName,
    string StatusColorHex,
    string StatusCategory,
    bool StatusIsFinal,
    int? CustomerId,
    string? CustomerName,
    int? ReceiverId,
    string? ReceiverName,
    int AccessoriesCount,
    int OrdersCount,
    bool HasGlb,
    int Version,
    DateTime UpdatedAtUtc,
    DateTime? DeletedAtUtc
);

public record DeviceAccessoryTagDto(int Id, string Code, string Name, string? Category, string? Note);
public record DeviceOrderTagDto(int Id, string Number, string? Status);

public record DeviceDetailDto(
    int Id,
    string SerialNumber,
    int ModelId,
    string ModelName,
    string? OrderNumber,
    int? UopId,
    string? UopName,
    string? SgpDate,
    int StatusId,
    string StatusName,
    string StatusColorHex,
    string StatusCategory,
    bool StatusIsFinal,
    int? CustomerId,
    string? CustomerName,
    int? ReceiverId,
    string? ReceiverName,
    string? Comments,
    string? ExtraEquipment,
    string? ExtraRequirements,
    AssetDto? GlbAsset,
    AssetDto? PosterAsset,
    AssetDto? EffectiveGlbAsset,
    AssetDto? EffectivePosterAsset,
    IReadOnlyList<DeviceAccessoryTagDto> Accessories,
    IReadOnlyList<DeviceOrderTagDto> Orders,
    int Version,
    DateTime CreatedAtUtc,
    DateTime UpdatedAtUtc,
    DateTime? DeletedAtUtc
);

public record DeviceKpiDto(
    int Total,
    int InProduction,
    int InStock,
    int Shipped,
    int Other
);

public record DeviceSaveRequest(
    string SerialNumber,
    int? ModelId,
    string? ModelText,
    string? OrderNumber,
    int? UopId,
    string? UopText,
    string? SgpDate,
    int StatusId,
    int? CustomerId,
    string? CustomerText,
    int? ReceiverId,
    string? ReceiverText,
    string? Comments,
    string? ExtraEquipment,
    string? ExtraRequirements,
    IReadOnlyList<int>? AccessoryIds,
    IReadOnlyList<int>? OrderIds,
    int? Version
);
