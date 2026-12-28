using DiffractoBase.Api.Data;
using DiffractoBase.Api.Dtos;
using DiffractoBase.Api.Entities;
using DiffractoBase.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DiffractoBase.Api.Controllers;

[ApiController]
[Route("api/dictionaries")]
[Authorize]
public class DictionariesController(AppDbContext db, AuditService auditService) : ControllerBase
{
    // ---------- Counterparties ----------
    [HttpGet("counterparties")]
    public async Task<ActionResult<IReadOnlyList<CounterpartyDto>>> GetCounterparties(
        [FromQuery] bool includeInactive = true,
        [FromQuery] bool onlyUsedInActiveDevices = false,
        CancellationToken ct = default)
    {
        var query = db.Counterparties.AsNoTracking();
        if (!includeInactive) query = query.Where(c => c.IsActive);

        var list = await query.OrderBy(c => c.Name).ToListAsync(ct);
        var usage = await db.Devices.AsNoTracking()
            .Where(d => d.DeletedAtUtc == null)
            .Select(d => new { d.CustomerId, d.ReceiverId })
            .ToListAsync(ct);

        var result = list.Select(c => new CounterpartyDto(
            c.Id, c.Name, c.TaxId, c.City, c.Address, c.Contacts, c.Type, c.IsActive,
            usage.Count(u => u.CustomerId == c.Id || u.ReceiverId == c.Id)
        ));

        if (onlyUsedInActiveDevices)
            result = result.Where(c => c.UsageCount > 0);

        return Ok(result.ToList());
    }

    [HttpPost("counterparties")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<ActionResult<CounterpartyDto>> CreateCounterparty([FromBody] CounterpartySaveRequest req, CancellationToken ct)
    {
        var name = req.Name?.Trim() ?? "";
        if (string.IsNullOrWhiteSpace(name))
            return BadRequest(new ApiError("VALIDATION_ERROR", "Название контрагента обязательно.", HttpContext.TraceIdentifier));

        var norm = AppDbContext.NormalizeKey(name);
        if (await db.Counterparties.AnyAsync(c => c.NameNormalized == norm, ct))
            return Conflict(new ApiError("DUPLICATE_NAME", $"Контрагент «{name}» уже существует.", HttpContext.TraceIdentifier));

        var entity = new Counterparty
        {
            Name = name,
            NameNormalized = norm,
            TaxId = req.TaxId?.Trim(),
            City = req.City?.Trim(),
            Address = req.Address?.Trim(),
            Contacts = req.Contacts?.Trim(),
            Type = string.IsNullOrWhiteSpace(req.Type) ? CounterpartyTypes.Both : req.Type,
            IsActive = req.IsActive
        };
        db.Counterparties.Add(entity);
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("Counterparty", entity.Id.ToString(), "Create", after: new { entity.Name, entity.Type }, ct: ct);

        return Ok(new CounterpartyDto(entity.Id, entity.Name, entity.TaxId, entity.City, entity.Address, entity.Contacts, entity.Type, entity.IsActive, 0));
    }

    [HttpPut("counterparties/{id:int}")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<ActionResult<CounterpartyDto>> UpdateCounterparty(int id, [FromBody] CounterpartySaveRequest req, CancellationToken ct)
    {
        var entity = await db.Counterparties.FindAsync([id], ct);
        if (entity == null) return NotFound();

        var name = req.Name?.Trim() ?? "";
        var norm = AppDbContext.NormalizeKey(name);
        if (await db.Counterparties.AnyAsync(c => c.Id != id && c.NameNormalized == norm, ct))
            return Conflict(new ApiError("DUPLICATE_NAME", $"Контрагент «{name}» уже существует.", HttpContext.TraceIdentifier));

        var before = new { entity.Name, entity.TaxId, entity.City, entity.Type, entity.IsActive };
        entity.Name = name;
        entity.NameNormalized = norm;
        entity.TaxId = req.TaxId?.Trim();
        entity.City = req.City?.Trim();
        entity.Address = req.Address?.Trim();
        entity.Contacts = req.Contacts?.Trim();
        entity.Type = string.IsNullOrWhiteSpace(req.Type) ? entity.Type : req.Type;
        entity.IsActive = req.IsActive;
        entity.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("Counterparty", entity.Id.ToString(), "Update", before: before, after: new { entity.Name, entity.TaxId, entity.City, entity.Type, entity.IsActive }, ct: ct);

        var usage = await db.Devices.CountAsync(d => d.DeletedAtUtc == null && (d.CustomerId == id || d.ReceiverId == id), ct);
        return Ok(new CounterpartyDto(entity.Id, entity.Name, entity.TaxId, entity.City, entity.Address, entity.Contacts, entity.Type, entity.IsActive, usage));
    }

    // ---------- Statuses ----------
    [HttpGet("statuses")]
    public async Task<ActionResult<IReadOnlyList<DeviceStatusDto>>> GetStatuses(
        [FromQuery] bool includeInactive = true,
        [FromQuery] bool onlyUsedInActiveDevices = false,
        CancellationToken ct = default)
    {
        var query = db.DeviceStatuses.AsNoTracking();
        if (!includeInactive) query = query.Where(s => s.IsActive);

        var list = await query.OrderBy(s => s.SortOrder).ThenBy(s => s.Name).ToListAsync(ct);
        var usage = await db.Devices.AsNoTracking()
            .Where(d => d.DeletedAtUtc == null)
            .GroupBy(d => d.StatusId)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);

        var result = list.Select(s => new DeviceStatusDto(
            s.Id, s.Name, s.ColorHex, s.Category, s.SortOrder, s.IsFinal, s.IsActive,
            usage.GetValueOrDefault(s.Id)
        ));

        if (onlyUsedInActiveDevices)
            result = result.Where(s => s.UsageCount > 0);

        return Ok(result.ToList());
    }

    [HttpPost("statuses")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<ActionResult<DeviceStatusDto>> CreateStatus([FromBody] DeviceStatusSaveRequest req, CancellationToken ct)
    {
        var name = req.Name?.Trim() ?? "";
        if (string.IsNullOrWhiteSpace(name))
            return BadRequest(new ApiError("VALIDATION_ERROR", "Название статуса обязательно.", HttpContext.TraceIdentifier));

        var norm = AppDbContext.NormalizeKey(name);
        if (await db.DeviceStatuses.AnyAsync(s => s.NameNormalized == norm, ct))
            return Conflict(new ApiError("DUPLICATE_NAME", $"Статус «{name}» уже существует.", HttpContext.TraceIdentifier));

        var entity = new DeviceStatus
        {
            Name = name,
            NameNormalized = norm,
            ColorHex = string.IsNullOrWhiteSpace(req.ColorHex) ? "#93B1A2" : req.ColorHex.Trim(),
            Category = string.IsNullOrWhiteSpace(req.Category) ? "Other" : req.Category.Trim(),
            SortOrder = req.SortOrder,
            IsFinal = req.IsFinal,
            IsActive = req.IsActive
        };
        db.DeviceStatuses.Add(entity);
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("DeviceStatus", entity.Id.ToString(), "Create", after: new { entity.Name, entity.ColorHex, entity.Category }, ct: ct);

        return Ok(new DeviceStatusDto(entity.Id, entity.Name, entity.ColorHex, entity.Category, entity.SortOrder, entity.IsFinal, entity.IsActive, 0));
    }

    [HttpPut("statuses/{id:int}")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<ActionResult<DeviceStatusDto>> UpdateStatus(int id, [FromBody] DeviceStatusSaveRequest req, CancellationToken ct)
    {
        var entity = await db.DeviceStatuses.FindAsync([id], ct);
        if (entity == null) return NotFound();

        var name = req.Name?.Trim() ?? "";
        var norm = AppDbContext.NormalizeKey(name);
        if (await db.DeviceStatuses.AnyAsync(s => s.Id != id && s.NameNormalized == norm, ct))
            return Conflict(new ApiError("DUPLICATE_NAME", $"Статус «{name}» уже существует.", HttpContext.TraceIdentifier));

        entity.Name = name;
        entity.NameNormalized = norm;
        entity.ColorHex = string.IsNullOrWhiteSpace(req.ColorHex) ? entity.ColorHex : req.ColorHex.Trim();
        entity.Category = string.IsNullOrWhiteSpace(req.Category) ? entity.Category : req.Category.Trim();
        entity.SortOrder = req.SortOrder;
        entity.IsFinal = req.IsFinal;
        entity.IsActive = req.IsActive;
        entity.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("DeviceStatus", entity.Id.ToString(), "Update", after: new { entity.Name, entity.ColorHex, entity.IsActive }, ct: ct);

        var usage = await db.Devices.CountAsync(d => d.DeletedAtUtc == null && d.StatusId == id, ct);
        return Ok(new DeviceStatusDto(entity.Id, entity.Name, entity.ColorHex, entity.Category, entity.SortOrder, entity.IsFinal, entity.IsActive, usage));
    }

    // ---------- UoP Options ----------
    [HttpGet("uop")]
    public async Task<ActionResult<IReadOnlyList<UopOptionDto>>> GetUop(
        [FromQuery] bool includeInactive = true,
        [FromQuery] bool onlyUsedInActiveDevices = false,
        CancellationToken ct = default)
    {
        var query = db.UopOptions.AsNoTracking();
        if (!includeInactive) query = query.Where(u => u.IsActive);

        var list = await query.OrderBy(u => u.Name).ToListAsync(ct);
        var usage = await db.Devices.AsNoTracking()
            .Where(d => d.DeletedAtUtc == null && d.UopId != null)
            .GroupBy(d => d.UopId!.Value)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);

        var result = list.Select(u => new UopOptionDto(u.Id, u.Name, u.Description, u.IsActive, usage.GetValueOrDefault(u.Id)));
        if (onlyUsedInActiveDevices)
            result = result.Where(u => u.UsageCount > 0);

        return Ok(result.ToList());
    }

    [HttpPost("uop")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<ActionResult<UopOptionDto>> CreateUop([FromBody] UopOptionSaveRequest req, CancellationToken ct)
    {
        var name = req.Name?.Trim() ?? "";
        if (string.IsNullOrWhiteSpace(name))
            return BadRequest(new ApiError("VALIDATION_ERROR", "Название УоП обязательно.", HttpContext.TraceIdentifier));

        var norm = AppDbContext.NormalizeKey(name);
        if (await db.UopOptions.AnyAsync(u => u.NameNormalized == norm, ct))
            return Conflict(new ApiError("DUPLICATE_NAME", $"Вариант «{name}» уже существует.", HttpContext.TraceIdentifier));

        var entity = new UopOption { Name = name, NameNormalized = norm, Description = req.Description?.Trim(), IsActive = req.IsActive };
        db.UopOptions.Add(entity);
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("UopOption", entity.Id.ToString(), "Create", after: new { entity.Name }, ct: ct);

        return Ok(new UopOptionDto(entity.Id, entity.Name, entity.Description, entity.IsActive, 0));
    }

    [HttpPut("uop/{id:int}")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<ActionResult<UopOptionDto>> UpdateUop(int id, [FromBody] UopOptionSaveRequest req, CancellationToken ct)
    {
        var entity = await db.UopOptions.FindAsync([id], ct);
        if (entity == null) return NotFound();

        var name = req.Name?.Trim() ?? "";
        var norm = AppDbContext.NormalizeKey(name);
        if (await db.UopOptions.AnyAsync(u => u.Id != id && u.NameNormalized == norm, ct))
            return Conflict(new ApiError("DUPLICATE_NAME", $"Вариант «{name}» уже существует.", HttpContext.TraceIdentifier));

        entity.Name = name;
        entity.NameNormalized = norm;
        entity.Description = req.Description?.Trim();
        entity.IsActive = req.IsActive;
        entity.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("UopOption", entity.Id.ToString(), "Update", after: new { entity.Name, entity.IsActive }, ct: ct);

        var usage = await db.Devices.CountAsync(d => d.DeletedAtUtc == null && d.UopId == id, ct);
        return Ok(new UopOptionDto(entity.Id, entity.Name, entity.Description, entity.IsActive, usage));
    }

    // ---------- Device Models ----------
    [HttpGet("models")]
    public async Task<ActionResult<IReadOnlyList<DeviceModelDto>>> GetModels(
        [FromQuery] bool includeInactive = true,
        [FromQuery] bool onlyUsedInActiveDevices = false,
        CancellationToken ct = default)
    {
        var query = db.DeviceModels.AsNoTracking()
            .Include(m => m.DefaultGlbAsset)
            .Include(m => m.DefaultPosterAsset)
            .AsQueryable();
        if (!includeInactive) query = query.Where(m => m.IsActive);

        var list = await query.OrderBy(m => m.Name).ToListAsync(ct);
        var usage = await db.Devices.AsNoTracking()
            .Where(d => d.DeletedAtUtc == null)
            .GroupBy(d => d.ModelId)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);

        var result = list.Select(m => new DeviceModelDto(
            m.Id, m.Name, m.Manufacturer, m.Description,
            AssetService.ToDto(m.DefaultGlbAsset),
            AssetService.ToDto(m.DefaultPosterAsset),
            m.IsActive,
            usage.GetValueOrDefault(m.Id)
        ));

        if (onlyUsedInActiveDevices)
            result = result.Where(m => m.UsageCount > 0);

        return Ok(result.ToList());
    }

    [HttpPost("models")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<ActionResult<DeviceModelDto>> CreateModel([FromBody] DeviceModelSaveRequest req, CancellationToken ct)
    {
        var name = req.Name?.Trim() ?? "";
        if (string.IsNullOrWhiteSpace(name))
            return BadRequest(new ApiError("VALIDATION_ERROR", "Название модели обязательно.", HttpContext.TraceIdentifier));

        var norm = AppDbContext.NormalizeKey(name);
        if (await db.DeviceModels.AnyAsync(m => m.NameNormalized == norm, ct))
            return Conflict(new ApiError("DUPLICATE_NAME", $"Модель «{name}» уже существует.", HttpContext.TraceIdentifier));

        var entity = new DeviceModel
        {
            Name = name,
            NameNormalized = norm,
            Manufacturer = req.Manufacturer?.Trim() ?? "Advin",
            Description = req.Description?.Trim(),
            IsActive = req.IsActive
        };
        db.DeviceModels.Add(entity);
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("DeviceModel", entity.Id.ToString(), "Create", after: new { entity.Name }, ct: ct);

        return Ok(new DeviceModelDto(entity.Id, entity.Name, entity.Manufacturer, entity.Description, null, null, entity.IsActive, 0));
    }

    [HttpPut("models/{id:int}")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<ActionResult<DeviceModelDto>> UpdateModel(int id, [FromBody] DeviceModelSaveRequest req, CancellationToken ct)
    {
        var entity = await db.DeviceModels.Include(m => m.DefaultGlbAsset).Include(m => m.DefaultPosterAsset).FirstOrDefaultAsync(m => m.Id == id, ct);
        if (entity == null) return NotFound();

        var name = req.Name?.Trim() ?? "";
        var norm = AppDbContext.NormalizeKey(name);
        if (await db.DeviceModels.AnyAsync(m => m.Id != id && m.NameNormalized == norm, ct))
            return Conflict(new ApiError("DUPLICATE_NAME", $"Модель «{name}» уже существует.", HttpContext.TraceIdentifier));

        entity.Name = name;
        entity.NameNormalized = norm;
        entity.Manufacturer = req.Manufacturer?.Trim();
        entity.Description = req.Description?.Trim();
        entity.IsActive = req.IsActive;
        entity.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("DeviceModel", entity.Id.ToString(), "Update", after: new { entity.Name, entity.IsActive }, ct: ct);

        var usage = await db.Devices.CountAsync(d => d.DeletedAtUtc == null && d.ModelId == id, ct);
        return Ok(new DeviceModelDto(
            entity.Id, entity.Name, entity.Manufacturer, entity.Description,
            AssetService.ToDto(entity.DefaultGlbAsset),
            AssetService.ToDto(entity.DefaultPosterAsset),
            entity.IsActive, usage));
    }
}
