using DiffractoBase.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DiffractoBase.Api.Controllers;

public record NotificationItemDto(
    string Id,
    string Severity, // warning, error, info
    string Title,
    string Message,
    string TargetTab,
    DateTime TimestampUtc
);

[ApiController]
[Route("api/notifications")]
[Authorize]
public class NotificationsController(AppDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<NotificationItemDto>>> List(CancellationToken ct)
    {
        var list = new List<NotificationItemDto>();
        var weekAgo = DateTime.UtcNow.AddDays(-7);

        // 1. Failed backups in last 7 days
        var failedBackups = await db.BackupRuns.AsNoTracking()
            .Where(b => b.Status == "failed" && b.FinishedAtUtc >= weekAgo)
            .OrderByDescending(b => b.FinishedAtUtc)
            .Take(5)
            .ToListAsync(ct);

        foreach (var b in failedBackups)
        {
            list.Add(new NotificationItemDto(
                $"backup-fail-{b.Id}",
                "error",
                "Ошибка резервного копирования",
                b.ErrorMessage ?? $"Файл {b.FileName} завершился с ошибкой.",
                "settings",
                b.FinishedAtUtc
            ));
        }

        // 2. Recent failed login attempts (Admin security hint)
        if (User.IsInRole("Admin"))
        {
            var failedLogins = await db.AuditLogs.AsNoTracking()
                .Where(a => a.Action == "LoginFailed" && a.TimestampUtc >= DateTime.UtcNow.AddDays(-1))
                .CountAsync(ct);

            if (failedLogins >= 3)
            {
                list.Add(new NotificationItemDto(
                    "sec-failed-logins",
                    "warning",
                    "Неудачные попытки входа",
                    $"За последние 24 часа зафиксировано {failedLogins} неудачных попыток входа.",
                    "audit",
                    DateTime.UtcNow
                ));
            }

            // 3. Pending user registrations
            var pendingUsers = await db.Users.AsNoTracking()
                .CountAsync(u => u.PendingApproval, ct);

            if (pendingUsers > 0)
            {
                list.Add(new NotificationItemDto(
                    "users-pending-approval",
                    "warning",
                    "Новые заявки на регистрацию",
                    $"Ожидают одобрения администратора: {pendingUsers} чел.",
                    "users",
                    DateTime.UtcNow
                ));
            }
        }

        return Ok(list.OrderByDescending(x => x.TimestampUtc).ToList());
    }
}
