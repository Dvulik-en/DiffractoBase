using DiffractoBase.Api.Data;
using DiffractoBase.Api.Dtos;
using DiffractoBase.Api.Entities;
using DiffractoBase.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DiffractoBase.Api.Controllers;

[ApiController]
[Route("api/accessories")]
[Authorize]
public class AccessoriesController(AppDbContext db, AuditService auditService) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<AccessoryDto>>> List(
        [FromQuery] string? search,
        [FromQuery] bool includeInactive = false,
        [FromQuery] bool onlyDeleted = false,
        CancellationToken ct = default)
    {
        var query = db.Accessories.AsNoTracking()
            .Include(a => a.GlbAsset)
            .Include(a => a.PosterAsset)
            .Include(a => a.DeviceAccessories).ThenInclude(da => da.Device)
            .AsQueryable();

        query = onlyDeleted ? query.Where(a => a.DeletedAtUtc != null) : query.Where(a => a.DeletedAtUtc == null);
        if (!onlyDeleted && !includeInactive)
            query = query.Where(a => a.IsActive);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim().ToLower();
            query = query.Where(a =>
                a.Code.ToLower().Contains(s) ||
                a.Name.ToLower().Contains(s) ||
                (a.Category != null && a.Category.ToLower().Contains(s)));
        }

        var items = await query.OrderBy(a => a.Name).ToListAsync(ct);
        return Ok(items.Select(ToDto).ToList());
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<AccessoryDto>> GetById(int id, CancellationToken ct)
    {
        var a = await db.Accessories.AsNoTracking()
            .Include(x => x.GlbAsset)
            .Include(x => x.PosterAsset)
            .Include(x => x.DeviceAccessories).ThenInclude(da => da.Device)
            .FirstOrDefaultAsync(x => x.Id == id, ct);

        if (a == null) return NotFound(new ApiError("NOT_FOUND", "Аксессуар не найден.", HttpContext.TraceIdentifier));
        return Ok(ToDto(a));
    }

    [HttpPost]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<ActionResult<AccessoryDto>> Create([FromBody] AccessorySaveRequest req, CancellationToken ct)
    {
        var code = req.Code?.Trim() ?? "";
        var name = req.Name?.Trim() ?? "";
        if (string.IsNullOrWhiteSpace(code) || string.IsNullOrWhiteSpace(name))
            return BadRequest(new ApiError("VALIDATION_ERROR", "Код и название обязательны.", HttpContext.TraceIdentifier));

        var norm = AppDbContext.NormalizeKey(code);
        if (await db.Accessories.AnyAsync(a => a.CodeNormalized == norm && a.DeletedAtUtc == null, ct))
            return Conflict(new ApiError("DUPLICATE_CODE", $"Аксессуар с кодом «{code}» уже существует.", HttpContext.TraceIdentifier));

        var entity = new Accessory
        {
            Code = code,
            CodeNormalized = norm,
            Name = name,
            Category = req.Category?.Trim(),
            Description = req.Description?.Trim(),
            IsActive = req.IsActive,
            Version = 1,
            CreatedAtUtc = DateTime.UtcNow,
            UpdatedAtUtc = DateTime.UtcNow
        };
        db.Accessories.Add(entity);
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("Accessory", entity.Id.ToString(), "Create", after: new { entity.Code, entity.Name, entity.Category }, ct: ct);

        return await GetById(entity.Id, ct);
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<ActionResult<AccessoryDto>> Update(int id, [FromBody] AccessorySaveRequest req, CancellationToken ct)
    {
        var entity = await db.Accessories.FirstOrDefaultAsync(a => a.Id == id && a.DeletedAtUtc == null, ct);
        if (entity == null) return NotFound(new ApiError("NOT_FOUND", "Аксессуар не найден.", HttpContext.TraceIdentifier));

        if (req.Version.HasValue && req.Version.Value != entity.Version)
            return Conflict(new ApiError("CONCURRENCY_CONFLICT", "Аксессуар был изменён другим пользователем.", HttpContext.TraceIdentifier));

        var code = req.Code?.Trim() ?? "";
        var name = req.Name?.Trim() ?? "";
        if (string.IsNullOrWhiteSpace(code) || string.IsNullOrWhiteSpace(name))
            return BadRequest(new ApiError("VALIDATION_ERROR", "Код и название обязательны.", HttpContext.TraceIdentifier));

        var norm = AppDbContext.NormalizeKey(code);
        if (await db.Accessories.AnyAsync(a => a.Id != id && a.CodeNormalized == norm && a.DeletedAtUtc == null, ct))
            return Conflict(new ApiError("DUPLICATE_CODE", $"Аксессуар с кодом «{code}» уже существует.", HttpContext.TraceIdentifier));

        var before = new { entity.Code, entity.Name, entity.Category, entity.IsActive };
        entity.Code = code;
        entity.CodeNormalized = norm;
        entity.Name = name;
        entity.Category = req.Category?.Trim();
        entity.Description = req.Description?.Trim();
        entity.IsActive = req.IsActive;
        entity.Version++;
        entity.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("Accessory", entity.Id.ToString(), "Update", before: before, after: new { entity.Code, entity.Name, entity.Category, entity.IsActive }, ct: ct);

        return await GetById(entity.Id, ct);
    }

    [HttpDelete("{id:int}")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<IActionResult> SoftDelete(int id, CancellationToken ct)
    {
        var entity = await db.Accessories.FirstOrDefaultAsync(a => a.Id == id && a.DeletedAtUtc == null, ct);
        if (entity == null) return NotFound(new ApiError("NOT_FOUND", "Аксессуар не найден.", HttpContext.TraceIdentifier));

        entity.DeletedAtUtc = DateTime.UtcNow;
        entity.UpdatedAtUtc = DateTime.UtcNow;
        entity.Version++;
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("Accessory", entity.Id.ToString(), "Delete", before: new { entity.Code, entity.Name }, ct: ct);
        return Ok(new { message = "Аксессуар перемещён в корзину." });
    }

    [HttpPost("{id:int}/restore")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<IActionResult> Restore(int id, CancellationToken ct)
    {
        var entity = await db.Accessories.FirstOrDefaultAsync(a => a.Id == id && a.DeletedAtUtc != null, ct);
        if (entity == null) return NotFound(new ApiError("NOT_FOUND", "Запись в корзине не найдена.", HttpContext.TraceIdentifier));

        entity.DeletedAtUtc = null;
        entity.UpdatedAtUtc = DateTime.UtcNow;
        entity.Version++;
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("Accessory", entity.Id.ToString(), "Restore", after: new { entity.Code, entity.Name }, ct: ct);
        return Ok(new { message = "Аксессуар восстановлен." });
    }

    [HttpDelete("{id:int}/purge")]
    [Authorize(Roles = UserRoles.Admin)]
    public async Task<IActionResult> Purge(int id, CancellationToken ct)
    {
        var entity = await db.Accessories.FirstOrDefaultAsync(a => a.Id == id && a.DeletedAtUtc != null, ct);
        if (entity == null) return NotFound(new ApiError("NOT_FOUND", "Запись в корзине не найдена.", HttpContext.TraceIdentifier));

        db.Accessories.Remove(entity);
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("Accessory", id.ToString(), "Purge", before: new { entity.Code, entity.Name }, ct: ct);
        return Ok(new { message = "Аксессуар окончательно удалён." });
    }

    private static AccessoryDto ToDto(Accessory a) => new(
        a.Id, a.Code, a.Name, a.Category, a.Description, a.IsActive,
        a.DeviceAccessories.Count(da => da.Device.DeletedAtUtc == null),
        AssetService.ToDto(a.GlbAsset),
        AssetService.ToDto(a.PosterAsset),
        a.Version, a.UpdatedAtUtc, a.DeletedAtUtc);
}
