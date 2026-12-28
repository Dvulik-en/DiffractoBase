using DiffractoBase.Api.Data;
using DiffractoBase.Api.Dtos;
using DiffractoBase.Api.Entities;
using DiffractoBase.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DiffractoBase.Api.Controllers;

[ApiController]
[Route("api/backups")]
[Authorize(Roles = UserRoles.Admin)]
public class BackupsController(AppDbContext db, BackupService backupService, AuditService auditService) : ControllerBase
{
    [HttpGet("settings")]
    public async Task<ActionResult<BackupSettingDto>> GetSettings(CancellationToken ct)
    {
        var s = await db.BackupSettings.AsNoTracking().FirstOrDefaultAsync(x => x.Id == 1, ct) ?? new BackupSetting();
        return Ok(new BackupSettingDto(s.AutoBackupEnabled, s.IntervalHours, s.RetentionDays, s.IncludeGlbAssets, s.UpdatedAtUtc));
    }

    [HttpPut("settings")]
    public async Task<ActionResult<BackupSettingDto>> UpdateSettings([FromBody] BackupSettingSaveRequest req, CancellationToken ct)
    {
        var s = await db.BackupSettings.FirstOrDefaultAsync(x => x.Id == 1, ct);
        if (s == null)
        {
            s = new BackupSetting { Id = 1 };
            db.BackupSettings.Add(s);
        }

        s.AutoBackupEnabled = req.AutoBackupEnabled;
        s.IntervalHours = Math.Clamp(req.IntervalHours, 1, 720);
        s.RetentionDays = Math.Clamp(req.RetentionDays, 1, 365);
        s.IncludeGlbAssets = req.IncludeGlbAssets;
        s.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("BackupSetting", "1", "Update", after: req, ct: ct);

        return Ok(new BackupSettingDto(s.AutoBackupEnabled, s.IntervalHours, s.RetentionDays, s.IncludeGlbAssets, s.UpdatedAtUtc));
    }

    [HttpGet("runs")]
    public async Task<ActionResult<IReadOnlyList<BackupRunDto>>> ListRuns(CancellationToken ct)
    {
        var runs = await db.BackupRuns.AsNoTracking()
            .OrderByDescending(r => r.FinishedAtUtc)
            .Take(50)
            .ToListAsync(ct);

        return Ok(runs.Select(r =>
        {
            bool exists = false;
            try { exists = System.IO.File.Exists(backupService.ResolveBackupPath(r.FileName)); } catch { }
            return new BackupRunDto(r.Id, r.FileName, r.Kind, r.Trigger, r.Status, r.SizeBytes, r.ErrorMessage, r.StartedAtUtc, r.FinishedAtUtc, r.TriggeredByUserId, exists);
        }).ToList());
    }

    [HttpPost("run")]
    public async Task<ActionResult<IReadOnlyList<BackupRunDto>>> RunNow(CancellationToken ct)
    {
        var userId = auditService.GetCurrentUserId();
        var runs = await backupService.RunBackupAsync("manual", userId, null, ct);
        await auditService.LogAsync("Backup", "manual", "RunBackup", after: new { count = runs.Count, files = runs.Select(r => r.FileName) }, ct: ct);

        return Ok(runs.Select(r => new BackupRunDto(
            r.Id, r.FileName, r.Kind, r.Trigger, r.Status, r.SizeBytes, r.ErrorMessage,
            r.StartedAtUtc, r.FinishedAtUtc, r.TriggeredByUserId,
            System.IO.File.Exists(backupService.ResolveBackupPath(r.FileName)))).ToList());
    }

    [HttpGet("download/{fileName}")]
    public async Task<IActionResult> Download(string fileName, CancellationToken ct)
    {
        var safePath = backupService.ResolveBackupPath(fileName);
        if (!System.IO.File.Exists(safePath))
            return NotFound(new ApiError("NOT_FOUND", "Файл бэкапа не найден.", HttpContext.TraceIdentifier));

        await auditService.LogAsync("Backup", fileName, "DownloadBackup", ct: ct);
        var contentType = fileName.EndsWith(".zip", StringComparison.OrdinalIgnoreCase)
            ? "application/zip"
            : "application/octet-stream";

        return PhysicalFile(safePath, contentType, Path.GetFileName(safePath));
    }

    [HttpPost("integrity-check")]
    public async Task<ActionResult<object>> CheckIntegrity(CancellationToken ct)
    {
        if (!db.Database.IsSqlite())
        {
            var canConnect = await db.Database.CanConnectAsync(ct);
            await auditService.LogAsync("Backup", "integrity", "IntegrityCheck", after: new { ok = canConnect, provider = "PostgreSQL" }, ct: ct);
            return Ok(new
            {
                ok = canConnect,
                messages = new[] { canConnect ? "PostgreSQL: соединение активно и работает штатно." : "PostgreSQL: нет соединения с БД." },
                checkedAtUtc = DateTime.UtcNow
            });
        }

        var results = new List<string>();
        await using var conn = db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open)
            await conn.OpenAsync(ct);

        await using var cmd = conn.CreateCommand();
        cmd.CommandText = "PRAGMA integrity_check;";
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            results.Add(reader.GetString(0));
        }

        var ok = results.Count == 1 && string.Equals(results[0], "ok", StringComparison.OrdinalIgnoreCase);
        await auditService.LogAsync("Backup", "integrity", "IntegrityCheck", after: new { ok, details = results }, ct: ct);

        return Ok(new { ok, messages = results, checkedAtUtc = DateTime.UtcNow });
    }

    [HttpPost("restore/{fileName}")]
    public async Task<ActionResult<object>> Restore(string fileName, CancellationToken ct)
    {
        if (!db.Database.IsSqlite())
            return BadRequest(new ApiError("NOT_SUPPORTED", "Восстановление файла .db доступно только для SQLite. Для PostgreSQL используйте pg_restore.", HttpContext.TraceIdentifier));

        if (!fileName.EndsWith(".db", StringComparison.OrdinalIgnoreCase))
            return BadRequest(new ApiError("INVALID_FILE", "Восстановление поддерживается только из файлов .db.", HttpContext.TraceIdentifier));

        var sourcePath = backupService.ResolveBackupPath(fileName);
        if (!System.IO.File.Exists(sourcePath))
            return NotFound(new ApiError("NOT_FOUND", "Файл бэкапа не найден.", HttpContext.TraceIdentifier));

        // 1. Validate backup integrity before touching live DB
        var backupConnStr = $"Data Source={sourcePath};Mode=ReadOnly";
        await using (var checkConn = new Microsoft.Data.Sqlite.SqliteConnection(backupConnStr))
        {
            await checkConn.OpenAsync(ct);
            await using var cmd = checkConn.CreateCommand();
            cmd.CommandText = "PRAGMA integrity_check;";
            var result = (await cmd.ExecuteScalarAsync(ct))?.ToString();
            if (!string.Equals(result, "ok", StringComparison.OrdinalIgnoreCase))
            {
                return BadRequest(new ApiError("CORRUPT_BACKUP", $"Резервная копия повреждена: {result}", HttpContext.TraceIdentifier));
            }
        }

        // 2. Make a safety snapshot of the current DB before restoring
        await backupService.RunBackupAsync("pre-restore", auditService.GetCurrentUserId(), false, ct);

        // 3. Copy backup over live SQLite DB path after clearing pools
        var targetDbPath = db.Database.GetDbConnection().DataSource;
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        System.IO.File.Copy(sourcePath, targetDbPath, overwrite: true);

        await auditService.LogAsync("Backup", fileName, "RestoreBackup", after: new { source = fileName }, ct: ct);
        return Ok(new { message = $"База данных восстановлена из {fileName}. Рекомендуется обновить страницу.", restoredFrom = fileName });
    }
}
