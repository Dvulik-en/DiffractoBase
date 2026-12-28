namespace DiffractoBase.Api.Dtos;

public record PagedResult<T>(
    IReadOnlyList<T> Items,
    int TotalCount,
    int Page,
    int PageSize
);

public record ApiError(
    string Code,
    string Message,
    string? RequestId = null,
    object? Details = null
);

public record AssetDto(
    int Id,
    string EntityType,
    int? EntityId,
    string Kind,
    string OriginalFileName,
    string Url,
    string ContentType,
    string Sha256,
    long SizeBytes,
    string? CameraPresetJson,
    DateTime UploadedAtUtc
);
