using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using DiffractoBase.Api.Data;
using DiffractoBase.Api.Entities;

namespace DiffractoBase.Api.Services;

public class AuditService(AppDbContext db, IHttpContextAccessor httpContextAccessor)
{
    public int? GetCurrentUserId()
    {
        var val = httpContextAccessor.HttpContext?.User.FindFirstValue(ClaimTypes.NameIdentifier);
        return int.TryParse(val, out var id) ? id : null;
    }

    public string? GetCurrentUsername()
    {
        return httpContextAccessor.HttpContext?.User.FindFirstValue(ClaimTypes.Name);
    }

    public async Task LogAsync(
        string entityType,
        string entityId,
        string action,
        object? before = null,
        object? after = null,
        int? overrideUserId = null,
        string? overrideUsername = null,
        CancellationToken ct = default)
    {
        var ctx = httpContextAccessor.HttpContext;
        string? diffJson = null;

        if (before != null || after != null)
        {
            diffJson = JsonSerializer.Serialize(new { before, after }, new JsonSerializerOptions
            {
                PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
                Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
                WriteIndented = false
            });
        }

        var entry = new AuditLog
        {
            TimestampUtc = DateTime.UtcNow,
            UserId = overrideUserId ?? GetCurrentUserId(),
            Username = overrideUsername ?? GetCurrentUsername(),
            EntityType = entityType,
            EntityId = entityId,
            Action = action,
            DiffJson = diffJson,
            IpAddress = ctx?.Connection.RemoteIpAddress?.ToString(),
            RequestId = ctx?.TraceIdentifier
        };

        db.AuditLogs.Add(entry);
        await db.SaveChangesAsync(ct);
    }
}
