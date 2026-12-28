using System.Globalization;
using DiffractoBase.Api.Data;
using DiffractoBase.Api.Dtos;
using DiffractoBase.Api.Entities;
using DiffractoBase.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DiffractoBase.Api.Controllers;

[ApiController]
[Route("api/orders")]
[Authorize]
public class OrdersController(AppDbContext db, AuditService auditService) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<OrderDto>>> List(
        [FromQuery] string? search,
        [FromQuery] bool includeInactive = false,
        [FromQuery] bool onlyDeleted = false,
        CancellationToken ct = default)
    {
        var query = db.Orders.AsNoTracking()
            .Include(o => o.Customer)
            .Include(o => o.DeviceOrders).ThenInclude(x => x.Device)
            .AsQueryable();

        query = onlyDeleted ? query.Where(o => o.DeletedAtUtc != null) : query.Where(o => o.DeletedAtUtc == null);
        if (!onlyDeleted && !includeInactive) query = query.Where(o => o.IsActive);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim().ToLower();
            query = query.Where(o =>
                o.Number.ToLower().Contains(s) ||
                (o.Customer != null && o.Customer.Name.ToLower().Contains(s)) ||
                (o.Status != null && o.Status.ToLower().Contains(s)));
        }

        var items = await query.OrderByDescending(o => o.UpdatedAtUtc).ToListAsync(ct);
        return Ok(items.Select(ToDto).ToList());
    }

    [HttpPost]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<ActionResult<OrderDto>> Create([FromBody] OrderSaveRequest req, CancellationToken ct)
    {
        var number = req.Number?.Trim() ?? "";
        if (string.IsNullOrWhiteSpace(number))
            return BadRequest(new ApiError("VALIDATION_ERROR", "Номер заказа обязателен.", HttpContext.TraceIdentifier));

        var norm = AppDbContext.NormalizeKey(number);
        if (await db.Orders.AnyAsync(o => o.NumberNormalized == norm && o.DeletedAtUtc == null, ct))
            return Conflict(new ApiError("DUPLICATE_NUMBER", $"Заказ «{number}» уже существует.", HttpContext.TraceIdentifier));

        var order = new Order
        {
            Number = number,
            NumberNormalized = norm,
            CustomerId = req.CustomerId,
            OrderDate = ParseDate(req.OrderDate),
            PlannedShipDate = ParseDate(req.PlannedShipDate),
            Status = req.Status?.Trim() ?? "В работе",
            Notes = req.Notes?.Trim(),
            IsActive = req.IsActive,
            Version = 1,
            CreatedAtUtc = DateTime.UtcNow,
            UpdatedAtUtc = DateTime.UtcNow
        };
        db.Orders.Add(order);
        await db.SaveChangesAsync(ct);

        if (req.DeviceIds != null)
        {
            foreach (var did in req.DeviceIds.Distinct())
                db.DeviceOrders.Add(new DeviceOrder { OrderId = order.Id, DeviceId = did });
            await db.SaveChangesAsync(ct);
        }

        await auditService.LogAsync("Order", order.Id.ToString(), "Create", after: new { order.Number, order.Status }, ct: ct);

        var loaded = await db.Orders.AsNoTracking().Include(o => o.Customer).Include(o => o.DeviceOrders).ThenInclude(x => x.Device).FirstAsync(o => o.Id == order.Id, ct);
        return Ok(ToDto(loaded));
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<ActionResult<OrderDto>> Update(int id, [FromBody] OrderSaveRequest req, CancellationToken ct)
    {
        var order = await db.Orders.Include(o => o.DeviceOrders).FirstOrDefaultAsync(o => o.Id == id && o.DeletedAtUtc == null, ct);
        if (order == null) return NotFound(new ApiError("NOT_FOUND", "Заказ не найден.", HttpContext.TraceIdentifier));

        if (req.Version.HasValue && req.Version.Value != order.Version)
            return Conflict(new ApiError("CONCURRENCY_CONFLICT", "Заказ был изменён другим пользователем.", HttpContext.TraceIdentifier));

        var number = req.Number?.Trim() ?? "";
        var norm = AppDbContext.NormalizeKey(number);
        if (await db.Orders.AnyAsync(o => o.Id != id && o.NumberNormalized == norm && o.DeletedAtUtc == null, ct))
            return Conflict(new ApiError("DUPLICATE_NUMBER", $"Заказ «{number}» уже существует.", HttpContext.TraceIdentifier));

        var before = new { order.Number, order.Status, order.CustomerId };
        order.Number = number;
        order.NumberNormalized = norm;
        order.CustomerId = req.CustomerId;
        order.OrderDate = ParseDate(req.OrderDate);
        order.PlannedShipDate = ParseDate(req.PlannedShipDate);
        order.Status = req.Status?.Trim() ?? order.Status;
        order.Notes = req.Notes?.Trim();
        order.IsActive = req.IsActive;
        order.Version++;
        order.UpdatedAtUtc = DateTime.UtcNow;

        if (req.DeviceIds != null)
        {
            db.DeviceOrders.RemoveRange(order.DeviceOrders);
            foreach (var did in req.DeviceIds.Distinct())
                db.DeviceOrders.Add(new DeviceOrder { OrderId = order.Id, DeviceId = did });
        }

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("Order", order.Id.ToString(), "Update", before: before, after: new { order.Number, order.Status, order.CustomerId }, ct: ct);

        var loaded = await db.Orders.AsNoTracking().Include(o => o.Customer).Include(o => o.DeviceOrders).ThenInclude(x => x.Device).FirstAsync(o => o.Id == order.Id, ct);
        return Ok(ToDto(loaded));
    }

    [HttpDelete("{id:int}")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<IActionResult> SoftDelete(int id, CancellationToken ct)
    {
        var order = await db.Orders.FirstOrDefaultAsync(o => o.Id == id && o.DeletedAtUtc == null, ct);
        if (order == null) return NotFound();
        order.DeletedAtUtc = DateTime.UtcNow;
        order.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("Order", order.Id.ToString(), "Delete", before: new { order.Number }, ct: ct);
        return Ok(new { message = "Заказ перемещён в корзину." });
    }

    [HttpPost("{id:int}/restore")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<IActionResult> Restore(int id, CancellationToken ct)
    {
        var order = await db.Orders.FirstOrDefaultAsync(o => o.Id == id && o.DeletedAtUtc != null, ct);
        if (order == null) return NotFound();
        order.DeletedAtUtc = null;
        order.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("Order", order.Id.ToString(), "Restore", after: new { order.Number }, ct: ct);
        return Ok(new { message = "Заказ восстановлен." });
    }

    private static DateOnly? ParseDate(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        if (DateOnly.TryParseExact(value.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)) return d;
        if (DateOnly.TryParseExact(value.Trim(), "dd.MM.yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out d)) return d;
        return null;
    }

    private static OrderDto ToDto(Order o) => new(
        o.Id, o.Number, o.CustomerId, o.Customer?.Name,
        o.OrderDate?.ToString("yyyy-MM-dd"),
        o.PlannedShipDate?.ToString("yyyy-MM-dd"),
        o.Status, o.Notes, o.IsActive,
        o.DeviceOrders.Count(x => x.Device.DeletedAtUtc == null),
        o.DeviceOrders.Where(x => x.Device.DeletedAtUtc == null).Select(x => x.DeviceId).ToList(),
        o.Version, o.UpdatedAtUtc, o.DeletedAtUtc);
}
