using DiffractoBase.Api.Data;
using DiffractoBase.Api.Dtos;
using DiffractoBase.Api.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DiffractoBase.Api.Controllers;

[ApiController]
[Route("api/audit")]
[Authorize(Roles = UserRoles.Admin)]
public class AuditLogsController(AppDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<PagedResult<AuditLogDto>>> List(
        [FromQuery] string? entityType,
        [FromQuery] string? action,
        [FromQuery] string? search,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var query = db.AuditLogs.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(entityType))
            query = query.Where(a => a.EntityType == entityType);
        if (!string.IsNullOrWhiteSpace(action))
            query = query.Where(a => a.Action == action);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim().ToLower();
            query = query.Where(a =>
                (a.Username != null && a.Username.ToLower().Contains(s)) ||
                a.EntityId.ToLower().Contains(s) ||
                (a.DiffJson != null && a.DiffJson.ToLower().Contains(s)));
        }

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(a => a.TimestampUtc)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(a => new AuditLogDto(
                a.Id, a.TimestampUtc, a.UserId, a.Username,
                a.EntityType, a.EntityId, a.Action, a.DiffJson, a.IpAddress, a.RequestId))
            .ToListAsync(ct);

        return Ok(new PagedResult<AuditLogDto>(items, total, page, pageSize));
    }
}
