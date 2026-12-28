using System.Globalization;
using ClosedXML.Excel;
using DiffractoBase.Api.Data;
using DiffractoBase.Api.Dtos;
using DiffractoBase.Api.Entities;
using DiffractoBase.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DiffractoBase.Api.Controllers;

[ApiController]
[Route("api/devices")]
[Authorize]
public class DevicesController(
    AppDbContext db,
    AuditService auditService,
    ExportService exportService) : ControllerBase
{
    [HttpGet("kpi")]
    public async Task<ActionResult<DeviceKpiDto>> GetKpi([FromQuery] bool includeInactive = false, CancellationToken ct = default)
    {
        var query = db.Devices.AsNoTracking().Include(d => d.Status).Where(d => d.DeletedAtUtc == null);
        if (!includeInactive)
            query = query.Where(d => !d.Status.IsFinal || d.Status.Category == "Shipped");

        var grouped = await query
            .GroupBy(d => d.Status.Category)
            .Select(g => new { Category = g.Key, Count = g.Count() })
            .ToListAsync(ct);

        var total = grouped.Sum(g => g.Count);
        int CountOf(string cat) => grouped.FirstOrDefault(g => g.Category == cat)?.Count ?? 0;

        return Ok(new DeviceKpiDto(total, CountOf("Production"), CountOf("Stock"), CountOf("Shipped"), CountOf("Other")));
    }

    [HttpGet]
    public async Task<ActionResult<PagedResult<DeviceSummaryDto>>> List(
        [FromQuery] string? search,
        [FromQuery] int? statusId,
        [FromQuery] int? customerId,
        [FromQuery] int? modelId,
        [FromQuery] string? sgpFrom,
        [FromQuery] string? sgpTo,
        [FromQuery] bool includeInactive = false,
        [FromQuery] bool onlyDeleted = false,
        [FromQuery] string? sortBy = "updatedAt",
        [FromQuery] string? sortDir = "desc",
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 25,
        CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var query = BuildFilteredQuery(search, statusId, customerId, modelId, sgpFrom, sgpTo, includeInactive, onlyDeleted);

        var total = await query.CountAsync(ct);

        var asc = string.Equals(sortDir, "asc", StringComparison.OrdinalIgnoreCase);
        query = (sortBy?.ToLowerInvariant()) switch
        {
            "serialnumber" => asc ? query.OrderBy(d => d.SerialNumber) : query.OrderByDescending(d => d.SerialNumber),
            "model" => asc ? query.OrderBy(d => d.Model.Name) : query.OrderByDescending(d => d.Model.Name),
            "sgpdate" => asc ? query.OrderBy(d => d.SgpDate) : query.OrderByDescending(d => d.SgpDate),
            "status" => asc ? query.OrderBy(d => d.Status.SortOrder) : query.OrderByDescending(d => d.Status.SortOrder),
            "customer" => asc ? query.OrderBy(d => d.Customer != null ? d.Customer.Name : "") : query.OrderByDescending(d => d.Customer != null ? d.Customer.Name : ""),
            _ => asc ? query.OrderBy(d => d.UpdatedAtUtc) : query.OrderByDescending(d => d.UpdatedAtUtc)
        };

        var items = await query
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(d => new DeviceSummaryDto(
                d.Id,
                d.SerialNumber,
                d.ModelId,
                d.Model.Name,
                d.OrderNumber,
                d.UopId,
                d.Uop != null ? d.Uop.Name : null,
                d.SgpDate.HasValue ? d.SgpDate.Value.ToString("yyyy-MM-dd") : null,
                d.StatusId,
                d.Status.Name,
                d.Status.ColorHex,
                d.Status.Category,
                d.Status.IsFinal,
                d.CustomerId,
                d.Customer != null ? d.Customer.Name : null,
                d.ReceiverId,
                d.Receiver != null ? d.Receiver.Name : null,
                d.DeviceAccessories.Count,
                d.DeviceOrders.Count,
                d.GlbAssetId != null || d.Model.DefaultGlbAssetId != null,
                d.Version,
                d.UpdatedAtUtc,
                d.DeletedAtUtc
            ))
            .ToListAsync(ct);

        return Ok(new PagedResult<DeviceSummaryDto>(items, total, page, pageSize));
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<DeviceDetailDto>> GetById(int id, CancellationToken ct)
    {
        var d = await db.Devices.AsNoTracking()
            .Include(x => x.Model).ThenInclude(m => m.DefaultGlbAsset)
            .Include(x => x.Model).ThenInclude(m => m.DefaultPosterAsset)
            .Include(x => x.Uop)
            .Include(x => x.Status)
            .Include(x => x.Customer)
            .Include(x => x.Receiver)
            .Include(x => x.GlbAsset)
            .Include(x => x.PosterAsset)
            .Include(x => x.DeviceAccessories).ThenInclude(da => da.Accessory)
            .Include(x => x.DeviceOrders).ThenInclude(doLink => doLink.Order)
            .FirstOrDefaultAsync(x => x.Id == id, ct);

        if (d == null) return NotFound(new ApiError("NOT_FOUND", "Прибор не найден.", HttpContext.TraceIdentifier));
        return Ok(ToDetailDto(d));
    }

    [HttpPost]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<ActionResult<DeviceDetailDto>> Create([FromBody] DeviceSaveRequest req, CancellationToken ct)
    {
        var serial = req.SerialNumber?.Trim() ?? "";
        if (string.IsNullOrWhiteSpace(serial))
            return BadRequest(new ApiError("VALIDATION_ERROR", "Серийный номер обязателен.", HttpContext.TraceIdentifier));

        var normalized = AppDbContext.NormalizeKey(serial);
        if (await db.Devices.AnyAsync(d => d.SerialNumberNormalized == normalized && d.DeletedAtUtc == null, ct))
            return Conflict(new ApiError("DUPLICATE_SERIAL", $"Прибор с серийным номером «{serial}» уже существует.", HttpContext.TraceIdentifier));

        var resolvedModelId = await ResolveModelIdAsync(req.ModelId, req.ModelText, ct);
        if (!resolvedModelId.HasValue)
            return BadRequest(new ApiError("VALIDATION_ERROR", "Укажите модель прибора.", HttpContext.TraceIdentifier));

        var resolvedUopId = await ResolveUopIdAsync(req.UopId, req.UopText, ct);
        var resolvedCustomerId = await ResolveCounterpartyIdAsync(req.CustomerId, req.CustomerText, CounterpartyTypes.Customer, ct);
        var resolvedReceiverId = await ResolveCounterpartyIdAsync(req.ReceiverId, req.ReceiverText, CounterpartyTypes.Receiver, ct);

        var device = new Device
        {
            SerialNumber = serial,
            SerialNumberNormalized = normalized,
            ModelId = resolvedModelId.Value,
            OrderNumber = string.IsNullOrWhiteSpace(req.OrderNumber) ? null : req.OrderNumber.Trim(),
            UopId = resolvedUopId,
            SgpDate = ParseDate(req.SgpDate),
            StatusId = req.StatusId,
            CustomerId = resolvedCustomerId,
            ReceiverId = resolvedReceiverId,
            Comments = req.Comments?.Trim(),
            ExtraEquipment = req.ExtraEquipment?.Trim(),
            ExtraRequirements = req.ExtraRequirements?.Trim(),
            Version = 1,
            CreatedAtUtc = DateTime.UtcNow,
            UpdatedAtUtc = DateTime.UtcNow
        };

        db.Devices.Add(device);
        await db.SaveChangesAsync(ct);

        await SyncLinksAsync(device.Id, req.AccessoryIds, req.OrderIds, ct);
        await auditService.LogAsync("Device", device.Id.ToString(), "Create", after: Snapshot(device), ct: ct);

        return await GetById(device.Id, ct);
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<ActionResult<DeviceDetailDto>> Update(int id, [FromBody] DeviceSaveRequest req, CancellationToken ct)
    {
        var device = await db.Devices
            .Include(d => d.DeviceAccessories)
            .Include(d => d.DeviceOrders)
            .FirstOrDefaultAsync(d => d.Id == id && d.DeletedAtUtc == null, ct);

        if (device == null) return NotFound(new ApiError("NOT_FOUND", "Прибор не найден.", HttpContext.TraceIdentifier));

        if (req.Version.HasValue && req.Version.Value != device.Version)
            return Conflict(new ApiError("CONCURRENCY_CONFLICT",
                "Прибор был изменён другим пользователем. Обновите карточку и повторите сохранение.",
                HttpContext.TraceIdentifier));

        var serial = req.SerialNumber?.Trim() ?? "";
        if (string.IsNullOrWhiteSpace(serial))
            return BadRequest(new ApiError("VALIDATION_ERROR", "Серийный номер обязателен.", HttpContext.TraceIdentifier));

        var normalized = AppDbContext.NormalizeKey(serial);
        if (await db.Devices.AnyAsync(d => d.Id != id && d.SerialNumberNormalized == normalized && d.DeletedAtUtc == null, ct))
            return Conflict(new ApiError("DUPLICATE_SERIAL", $"Прибор с серийным номером «{serial}» уже существует.", HttpContext.TraceIdentifier));

        var resolvedModelId = await ResolveModelIdAsync(req.ModelId, req.ModelText, ct);
        if (!resolvedModelId.HasValue)
            return BadRequest(new ApiError("VALIDATION_ERROR", "Укажите модель прибора.", HttpContext.TraceIdentifier));

        var before = Snapshot(device);

        device.SerialNumber = serial;
        device.SerialNumberNormalized = normalized;
        device.ModelId = resolvedModelId.Value;
        device.OrderNumber = string.IsNullOrWhiteSpace(req.OrderNumber) ? null : req.OrderNumber.Trim();
        device.UopId = await ResolveUopIdAsync(req.UopId, req.UopText, ct);
        device.SgpDate = ParseDate(req.SgpDate);
        device.StatusId = req.StatusId;
        device.CustomerId = await ResolveCounterpartyIdAsync(req.CustomerId, req.CustomerText, CounterpartyTypes.Customer, ct);
        device.ReceiverId = await ResolveCounterpartyIdAsync(req.ReceiverId, req.ReceiverText, CounterpartyTypes.Receiver, ct);
        device.Comments = req.Comments?.Trim();
        device.ExtraEquipment = req.ExtraEquipment?.Trim();
        device.ExtraRequirements = req.ExtraRequirements?.Trim();
        device.Version++;
        device.UpdatedAtUtc = DateTime.UtcNow;

        await SyncLinksAsync(device.Id, req.AccessoryIds, req.OrderIds, ct);
        await db.SaveChangesAsync(ct);
        await CleanupOrphanedDictionariesAsync(ct);

        await auditService.LogAsync("Device", device.Id.ToString(), "Update", before: before, after: Snapshot(device), ct: ct);
        return await GetById(device.Id, ct);
    }

    [HttpDelete("{id:int}")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<IActionResult> SoftDelete(int id, CancellationToken ct)
    {
        var device = await db.Devices.FirstOrDefaultAsync(d => d.Id == id && d.DeletedAtUtc == null, ct);
        if (device == null) return NotFound(new ApiError("NOT_FOUND", "Прибор не найден.", HttpContext.TraceIdentifier));

        device.DeletedAtUtc = DateTime.UtcNow;
        device.UpdatedAtUtc = DateTime.UtcNow;
        device.Version++;
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("Device", device.Id.ToString(), "Delete", before: Snapshot(device), ct: ct);
        return Ok(new { message = "Прибор перемещён в корзину." });
    }

    [HttpPost("{id:int}/restore")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<IActionResult> Restore(int id, CancellationToken ct)
    {
        var device = await db.Devices.FirstOrDefaultAsync(d => d.Id == id && d.DeletedAtUtc != null, ct);
        if (device == null) return NotFound(new ApiError("NOT_FOUND", "Запись в корзине не найдена.", HttpContext.TraceIdentifier));

        if (await db.Devices.AnyAsync(d => d.Id != id && d.SerialNumberNormalized == device.SerialNumberNormalized && d.DeletedAtUtc == null, ct))
            return Conflict(new ApiError("DUPLICATE_SERIAL", "Активный прибор с таким серийным номером уже существует.", HttpContext.TraceIdentifier));

        device.DeletedAtUtc = null;
        device.UpdatedAtUtc = DateTime.UtcNow;
        device.Version++;
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("Device", device.Id.ToString(), "Restore", after: Snapshot(device), ct: ct);
        return Ok(new { message = "Прибор восстановлен." });
    }

    [HttpDelete("{id:int}/purge")]
    [Authorize(Roles = UserRoles.Admin)]
    public async Task<IActionResult> Purge(int id, CancellationToken ct)
    {
        var device = await db.Devices.FirstOrDefaultAsync(d => d.Id == id && d.DeletedAtUtc != null, ct);
        if (device == null) return NotFound(new ApiError("NOT_FOUND", "Запись в корзине не найдена.", HttpContext.TraceIdentifier));

        var before = Snapshot(device);
        db.Devices.Remove(device);
        await db.SaveChangesAsync(ct);
        await CleanupOrphanedDictionariesAsync(ct);

        await auditService.LogAsync("Device", id.ToString(), "Purge", before: before, ct: ct);
        return Ok(new { message = "Прибор окончательно удалён." });
    }

    [HttpGet("export")]
    public async Task<IActionResult> Export(
        [FromQuery] string? search,
        [FromQuery] int? statusId,
        [FromQuery] int? customerId,
        [FromQuery] int? modelId,
        [FromQuery] string? sgpFrom,
        [FromQuery] string? sgpTo,
        [FromQuery] bool includeInactive = false,
        CancellationToken ct = default)
    {
        var devices = await BuildFilteredQuery(search, statusId, customerId, modelId, sgpFrom, sgpTo, includeInactive, false)
            .Include(d => d.DeviceAccessories).ThenInclude(da => da.Accessory)
            .Include(d => d.DeviceOrders).ThenInclude(x => x.Order)
            .OrderByDescending(d => d.UpdatedAtUtc)
            .ToListAsync(ct);

        var bytes = exportService.ExportDevicesToXlsx(devices);
        await auditService.LogAsync("Device", "export", "Export", after: new { count = devices.Count }, ct: ct);

        var fileName = $"diffractobase_devices_{DateTime.UtcNow:yyyyMMdd_HHmm}.xlsx";
        return File(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", fileName);
    }

    [HttpGet("{id:int}/audit")]
    public async Task<ActionResult<IReadOnlyList<AuditLogDto>>> GetDeviceAudit(int id, CancellationToken ct)
    {
        var idStr = id.ToString();
        var items = await db.AuditLogs.AsNoTracking()
            .Where(a => a.EntityType == "Device" && a.EntityId == idStr)
            .OrderByDescending(a => a.TimestampUtc)
            .Take(100)
            .Select(a => new AuditLogDto(
                a.Id, a.TimestampUtc, a.UserId, a.Username,
                a.EntityType, a.EntityId, a.Action, a.DiffJson, a.IpAddress, a.RequestId))
            .ToListAsync(ct);

        return Ok(items);
    }

    [HttpPost("import")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    [RequestSizeLimit(15 * 1024 * 1024)]
    public async Task<ActionResult<object>> ImportExcel(
        [FromForm] IFormFile file,
        [FromForm] bool dryRun = false,
        CancellationToken ct = default)
    {
        if (file == null || file.Length == 0)
            return BadRequest(new ApiError("VALIDATION_ERROR", "Файл не выбран или пуст.", HttpContext.TraceIdentifier));

        var ext = Path.GetExtension(file.FileName ?? "").ToLowerInvariant();
        if (ext is not (".xlsx" or ".csv"))
            return BadRequest(new ApiError("VALIDATION_ERROR", "Поддерживаются только файлы .xlsx и .csv.", HttpContext.TraceIdentifier));

        var rows = new List<Dictionary<string, string>>();
        await using var stream = file.OpenReadStream();

        if (ext == ".xlsx")
        {
            using var wb = new XLWorkbook(stream);
            var ws = wb.Worksheets.First();
            var lastCol = ws.LastColumnUsed()?.ColumnNumber() ?? 0;
            var lastRow = ws.LastRowUsed()?.RowNumber() ?? 0;
            if (lastRow < 2 || lastCol == 0)
                return BadRequest(new ApiError("VALIDATION_ERROR", "Таблица пуста или не содержит строк данных."));

            var headers = new List<string>();
            for (var c = 1; c <= lastCol; c++)
                headers.Add(ws.Cell(1, c).GetString().Trim().ToLowerInvariant());

            for (var r = 2; r <= lastRow; r++)
            {
                var dict = new Dictionary<string, string>();
                var hasAny = false;
                for (var c = 1; c <= lastCol; c++)
                {
                    var val = ws.Cell(r, c).GetString().Trim();
                    if (!string.IsNullOrEmpty(val)) hasAny = true;
                    dict[headers[c - 1]] = val;
                }
                if (hasAny) rows.Add(dict);
            }
        }
        else
        {
            using var reader = new StreamReader(stream);
            var headerLine = await reader.ReadLineAsync(ct);
            if (string.IsNullOrWhiteSpace(headerLine))
                return BadRequest(new ApiError("VALIDATION_ERROR", "CSV-файл пуст."));

            var sep = headerLine.Contains(';') ? ';' : ',';
            var headers = headerLine.Split(sep).Select(h => h.Trim().Trim('"').ToLowerInvariant()).ToArray();
            string? line;
            while ((line = await reader.ReadLineAsync(ct)) != null)
            {
                if (string.IsNullOrWhiteSpace(line)) continue;
                var parts = line.Split(sep);
                var dict = new Dictionary<string, string>();
                for (var i = 0; i < headers.Length && i < parts.Length; i++)
                    dict[headers[i]] = parts[i].Trim().Trim('"');
                rows.Add(dict);
            }
        }

        string GetVal(Dictionary<string, string> row, params string[] keys)
        {
            foreach (var k in keys)
                if (row.TryGetValue(k, out var v) && !string.IsNullOrWhiteSpace(v))
                    return v.Trim();
            return "";
        }

        var models = await db.DeviceModels.ToListAsync(ct);
        var statuses = await db.DeviceStatuses.ToListAsync(ct);
        var uops = await db.UopOptions.ToListAsync(ct);
        var cps = await db.Counterparties.ToListAsync(ct);

        int created = 0, updated = 0, skipped = 0;
        var errors = new List<string>();
        var rowIndex = 1;

        foreach (var row in rows)
        {
            rowIndex++;
            var serial = GetVal(row, "серийный номер", "serial_number", "serial", "s/n", "серийный №");
            if (string.IsNullOrWhiteSpace(serial))
            {
                skipped++;
                errors.Add($"Стр. {rowIndex}: пустой серийный номер.");
                continue;
            }

            var norm = AppDbContext.NormalizeKey(serial);
            var existing = await db.Devices.FirstOrDefaultAsync(d => d.SerialNumberNormalized == norm && d.DeletedAtUtc == null, ct);

            var modelName = GetVal(row, "модель", "model");
            var statusName = GetVal(row, "статус", "status");
            var orderNum = GetVal(row, "номер ордера", "ордер", "order_number", "order");
            var uopName = GetVal(row, "уоп", "uop");
            var sgpStr = GetVal(row, "дата сгп", "сгп", "sgp_date");
            var custName = GetVal(row, "покупатель", "customer");
            var recvName = GetVal(row, "грузополучатель", "receiver");
            var comments = GetVal(row, "комментарии", "комментарий", "comments");
            var extraEquip = GetVal(row, "доп. комплектация", "доп комплектация", "extra_equipment");
            var extraReq = GetVal(row, "доп. требования", "extra_requirements");

            int? modelId = null;
            if (!string.IsNullOrEmpty(modelName))
            {
                var mn = AppDbContext.NormalizeKey(modelName);
                var m = models.FirstOrDefault(x => x.NameNormalized == mn);
                if (m == null && !dryRun)
                {
                    m = new DeviceModel { Name = modelName, NameNormalized = mn, Manufacturer = "Advin", IsActive = true };
                    db.DeviceModels.Add(m);
                    await db.SaveChangesAsync(ct);
                    models.Add(m);
                }
                modelId = m?.Id;
            }

            int? statusId = null;
            if (!string.IsNullOrEmpty(statusName))
            {
                var sn = AppDbContext.NormalizeKey(statusName);
                var st = statuses.FirstOrDefault(x => x.NameNormalized == sn);
                if (st == null && !dryRun)
                {
                    st = new DeviceStatus { Name = statusName, NameNormalized = sn, ColorHex = "#93B1A2", Category = "Other", SortOrder = 50, IsActive = true };
                    db.DeviceStatuses.Add(st);
                    await db.SaveChangesAsync(ct);
                    statuses.Add(st);
                }
                statusId = st?.Id;
            }

            int? uopId = null;
            if (!string.IsNullOrEmpty(uopName))
            {
                var un = AppDbContext.NormalizeKey(uopName);
                var u = uops.FirstOrDefault(x => x.NameNormalized == un);
                if (u == null && !dryRun)
                {
                    u = new UopOption { Name = uopName, NameNormalized = un, IsActive = true };
                    db.UopOptions.Add(u);
                    await db.SaveChangesAsync(ct);
                    uops.Add(u);
                }
                uopId = u?.Id;
            }

            int? custId = null;
            if (!string.IsNullOrEmpty(custName))
            {
                var cn = AppDbContext.NormalizeKey(custName);
                var cp = cps.FirstOrDefault(x => x.NameNormalized == cn);
                if (cp == null && !dryRun)
                {
                    cp = new Counterparty { Name = custName, NameNormalized = cn, Type = CounterpartyTypes.Both, IsActive = true };
                    db.Counterparties.Add(cp);
                    await db.SaveChangesAsync(ct);
                    cps.Add(cp);
                }
                custId = cp?.Id;
            }

            int? recvId = null;
            if (!string.IsNullOrEmpty(recvName))
            {
                var rn = AppDbContext.NormalizeKey(recvName);
                var rp = cps.FirstOrDefault(x => x.NameNormalized == rn);
                if (rp == null && !dryRun)
                {
                    rp = new Counterparty { Name = recvName, NameNormalized = rn, Type = CounterpartyTypes.Both, IsActive = true };
                    db.Counterparties.Add(rp);
                    await db.SaveChangesAsync(ct);
                    cps.Add(rp);
                }
                recvId = rp?.Id;
            }

            if (existing != null)
            {
                if (!dryRun)
                {
                    if (modelId.HasValue) existing.ModelId = modelId.Value;
                    if (statusId.HasValue) existing.StatusId = statusId.Value;
                    if (!string.IsNullOrEmpty(orderNum)) existing.OrderNumber = orderNum;
                    if (uopId.HasValue) existing.UopId = uopId.Value;
                    var parsedSgp = ParseDate(sgpStr);
                    if (parsedSgp.HasValue) existing.SgpDate = parsedSgp;
                    if (custId.HasValue) existing.CustomerId = custId.Value;
                    if (recvId.HasValue) existing.ReceiverId = recvId.Value;
                    if (!string.IsNullOrEmpty(comments)) existing.Comments = comments;
                    if (!string.IsNullOrEmpty(extraEquip)) existing.ExtraEquipment = extraEquip;
                    if (!string.IsNullOrEmpty(extraReq)) existing.ExtraRequirements = extraReq;
                    existing.Version++;
                    existing.UpdatedAtUtc = DateTime.UtcNow;
                }
                updated++;
            }
            else
            {
                var resolvedModel = modelId ?? models.FirstOrDefault()?.Id;
                var resolvedStatus = statusId ?? statuses.FirstOrDefault()?.Id;
                if (!resolvedModel.HasValue || !resolvedStatus.HasValue)
                {
                    skipped++;
                    errors.Add($"Стр. {rowIndex} ({serial}): не заданы модель/статус.");
                    continue;
                }

                if (!dryRun)
                {
                    var d = new Device
                    {
                        SerialNumber = serial,
                        SerialNumberNormalized = norm,
                        ModelId = resolvedModel.Value,
                        StatusId = resolvedStatus.Value,
                        OrderNumber = string.IsNullOrEmpty(orderNum) ? null : orderNum,
                        UopId = uopId,
                        SgpDate = ParseDate(sgpStr),
                        CustomerId = custId,
                        ReceiverId = recvId,
                        Comments = string.IsNullOrEmpty(comments) ? null : comments,
                        ExtraEquipment = string.IsNullOrEmpty(extraEquip) ? null : extraEquip,
                        ExtraRequirements = string.IsNullOrEmpty(extraReq) ? null : extraReq,
                        Version = 1,
                        CreatedAtUtc = DateTime.UtcNow,
                        UpdatedAtUtc = DateTime.UtcNow
                    };
                    db.Devices.Add(d);
                }
                created++;
            }
        }

        if (!dryRun)
        {
            await db.SaveChangesAsync(ct);
            await auditService.LogAsync("Device", "import", "ImportExcel", after: new { file.FileName, created, updated, skipped }, ct: ct);
        }

        return Ok(new { dryRun, totalRows = rows.Count, created, updated, skipped, errors });
    }

    private IQueryable<Device> BuildFilteredQuery(
        string? search,
        int? statusId,
        int? customerId,
        int? modelId,
        string? sgpFrom,
        string? sgpTo,
        bool includeInactive,
        bool onlyDeleted)
    {
        var query = db.Devices.AsNoTracking()
            .Include(d => d.Model)
            .Include(d => d.Uop)
            .Include(d => d.Status)
            .Include(d => d.Customer)
            .Include(d => d.Receiver)
            .AsQueryable();

        query = onlyDeleted ? query.Where(d => d.DeletedAtUtc != null) : query.Where(d => d.DeletedAtUtc == null);

        if (!onlyDeleted && !includeInactive)
            query = query.Where(d => !d.Status.IsFinal || d.Status.Category == "Shipped");

        if (statusId.HasValue) query = query.Where(d => d.StatusId == statusId.Value);
        if (customerId.HasValue) query = query.Where(d => d.CustomerId == customerId.Value);
        if (modelId.HasValue) query = query.Where(d => d.ModelId == modelId.Value);

        var fromDate = ParseDate(sgpFrom);
        var toDate = ParseDate(sgpTo);
        if (fromDate.HasValue) query = query.Where(d => d.SgpDate >= fromDate.Value);
        if (toDate.HasValue) query = query.Where(d => d.SgpDate <= toDate.Value);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim().ToLower();
            query = query.Where(d =>
                d.SerialNumber.ToLower().Contains(s) ||
                (d.OrderNumber != null && d.OrderNumber.ToLower().Contains(s)) ||
                d.Model.Name.ToLower().Contains(s) ||
                (d.Customer != null && d.Customer.Name.ToLower().Contains(s)) ||
                (d.Receiver != null && d.Receiver.Name.ToLower().Contains(s)));
        }

        return query;
    }

    private async Task SyncLinksAsync(int deviceId, IReadOnlyList<int>? accessoryIds, IReadOnlyList<int>? orderIds, CancellationToken ct)
    {
        if (accessoryIds != null)
        {
            var existing = await db.DeviceAccessories.Where(x => x.DeviceId == deviceId).ToListAsync(ct);
            db.DeviceAccessories.RemoveRange(existing);
            foreach (var accId in accessoryIds.Distinct())
            {
                db.DeviceAccessories.Add(new DeviceAccessory { DeviceId = deviceId, AccessoryId = accId });
            }
        }

        if (orderIds != null)
        {
            var existing = await db.DeviceOrders.Where(x => x.DeviceId == deviceId).ToListAsync(ct);
            db.DeviceOrders.RemoveRange(existing);
            foreach (var orderId in orderIds.Distinct())
            {
                db.DeviceOrders.Add(new DeviceOrder { DeviceId = deviceId, OrderId = orderId });
            }
        }

        await db.SaveChangesAsync(ct);
    }

    private async Task<int?> ResolveUopIdAsync(int? uopId, string? uopText, CancellationToken ct)
    {
        if (uopText is not null)
        {
            var trimmed = uopText.Trim();
            if (string.IsNullOrEmpty(trimmed)) return null;

            var norm = AppDbContext.NormalizeKey(trimmed);
            var existing = await db.UopOptions.FirstOrDefaultAsync(u => u.NameNormalized == norm, ct);
            if (existing != null)
            {
                if (!existing.IsActive) existing.IsActive = true;
                return existing.Id;
            }

            var created = new UopOption
            {
                Name = trimmed,
                NameNormalized = norm,
                IsActive = true,
                CreatedAtUtc = DateTime.UtcNow,
                UpdatedAtUtc = DateTime.UtcNow
            };
            db.UopOptions.Add(created);
            await db.SaveChangesAsync(ct);
            return created.Id;
        }

        return uopId;
    }

    private async Task<int?> ResolveModelIdAsync(int? id, string? text, CancellationToken ct)
    {
        if (text is not null)
        {
            var trimmed = text.Trim();
            if (string.IsNullOrEmpty(trimmed)) return null;

            var norm = AppDbContext.NormalizeKey(trimmed);
            var existing = await db.DeviceModels.FirstOrDefaultAsync(m => m.NameNormalized == norm, ct);
            if (existing != null)
            {
                if (!existing.IsActive) existing.IsActive = true;
                return existing.Id;
            }

            var created = new DeviceModel
            {
                Name = trimmed,
                NameNormalized = norm,
                Manufacturer = "Advin",
                IsActive = true,
                CreatedAtUtc = DateTime.UtcNow,
                UpdatedAtUtc = DateTime.UtcNow
            };
            db.DeviceModels.Add(created);
            await db.SaveChangesAsync(ct);
            return created.Id;
        }

        return id;
    }

    private async Task CleanupOrphanedDictionariesAsync(CancellationToken ct)
    {
        // Remove Models not referenced by ANY device (active or trashed)
        var usedModelIds = await db.Devices.Select(d => d.ModelId).Distinct().ToListAsync(ct);
        var orphanModels = await db.DeviceModels.Where(m => !usedModelIds.Contains(m.Id)).ToListAsync(ct);
        if (orphanModels.Count > 0) db.DeviceModels.RemoveRange(orphanModels);

        // Remove UoP values not referenced by ANY device (active or trashed)
        var usedUopIds = await db.Devices.Where(d => d.UopId != null).Select(d => d.UopId!.Value).Distinct().ToListAsync(ct);
        var orphanUops = await db.UopOptions.Where(u => !usedUopIds.Contains(u.Id)).ToListAsync(ct);
        if (orphanUops.Count > 0) db.UopOptions.RemoveRange(orphanUops);

        // Remove Counterparties not referenced by ANY device or order
        var usedCustIds = await db.Devices.Where(d => d.CustomerId != null).Select(d => d.CustomerId!.Value).Distinct().ToListAsync(ct);
        var usedRecvIds = await db.Devices.Where(d => d.ReceiverId != null).Select(d => d.ReceiverId!.Value).Distinct().ToListAsync(ct);
        var usedOrderCustIds = await db.Orders.Where(o => o.CustomerId != null).Select(o => o.CustomerId!.Value).Distinct().ToListAsync(ct);
        var allUsedCpIds = usedCustIds.Union(usedRecvIds).Union(usedOrderCustIds).ToHashSet();
        var orphanCps = await db.Counterparties.Where(c => !allUsedCpIds.Contains(c.Id)).ToListAsync(ct);
        if (orphanCps.Count > 0) db.Counterparties.RemoveRange(orphanCps);

        if (orphanModels.Count > 0 || orphanUops.Count > 0 || orphanCps.Count > 0)
        {
            await db.SaveChangesAsync(ct);
        }
    }

    private async Task<int?> ResolveCounterpartyIdAsync(int? id, string? text, string defaultType, CancellationToken ct)
    {
        if (text is not null)
        {
            var trimmed = text.Trim();
            if (string.IsNullOrEmpty(trimmed)) return null;

            var norm = AppDbContext.NormalizeKey(trimmed);
            var existing = await db.Counterparties.FirstOrDefaultAsync(c => c.NameNormalized == norm, ct);
            if (existing != null)
            {
                if (!existing.IsActive) existing.IsActive = true;
                return existing.Id;
            }

            var created = new Counterparty
            {
                Name = trimmed,
                NameNormalized = norm,
                Type = defaultType,
                IsActive = true,
                CreatedAtUtc = DateTime.UtcNow,
                UpdatedAtUtc = DateTime.UtcNow
            };
            db.Counterparties.Add(created);
            await db.SaveChangesAsync(ct);
            return created.Id;
        }

        return id;
    }

    private static DateOnly? ParseDate(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        if (DateOnly.TryParseExact(value.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d))
            return d;
        if (DateOnly.TryParseExact(value.Trim(), "dd.MM.yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out d))
            return d;
        return null;
    }

    private static object Snapshot(Device d) => new
    {
        d.Id,
        d.SerialNumber,
        d.ModelId,
        d.OrderNumber,
        d.UopId,
        SgpDate = d.SgpDate?.ToString("yyyy-MM-dd"),
        d.StatusId,
        d.CustomerId,
        d.ReceiverId,
        d.Comments,
        d.ExtraEquipment,
        d.ExtraRequirements,
        d.Version
    };

    private static DeviceDetailDto ToDetailDto(Device d) => new(
        d.Id,
        d.SerialNumber,
        d.ModelId,
        d.Model.Name,
        d.OrderNumber,
        d.UopId,
        d.Uop?.Name,
        d.SgpDate?.ToString("yyyy-MM-dd"),
        d.StatusId,
        d.Status.Name,
        d.Status.ColorHex,
        d.Status.Category,
        d.Status.IsFinal,
        d.CustomerId,
        d.Customer?.Name,
        d.ReceiverId,
        d.Receiver?.Name,
        d.Comments,
        d.ExtraEquipment,
        d.ExtraRequirements,
        AssetService.ToDto(d.GlbAsset),
        AssetService.ToDto(d.PosterAsset),
        AssetService.ToDto(d.GlbAsset ?? d.Model.DefaultGlbAsset),
        AssetService.ToDto(d.PosterAsset ?? d.Model.DefaultPosterAsset),
        d.DeviceAccessories.Select(da => new DeviceAccessoryTagDto(da.AccessoryId, da.Accessory.Code, da.Accessory.Name, da.Accessory.Category, da.Note)).ToList(),
        d.DeviceOrders.Select(x => new DeviceOrderTagDto(x.OrderId, x.Order.Number, x.Order.Status)).ToList(),
        d.Version,
        d.CreatedAtUtc,
        d.UpdatedAtUtc,
        d.DeletedAtUtc
    );
}
