using System.IO.Compression;
using System.Text.Json;
using DiffractoBase.Api.Data;
using DiffractoBase.Api.Dtos;
using DiffractoBase.Api.Entities;
using DiffractoBase.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DiffractoBase.Api.Controllers;

public record UpdateSettingDto(
    bool AutoCheckEnabled,
    bool AutoApplyOnPush,
    string RepoUrl,
    string RepoBranch,
    int CheckIntervalHours,
    string? WebhookUrl,
    string CurrentVersion,
    DateTime? LastCheckedAtUtc,
    string LastStatus,
    string? PendingVersion,
    string? PendingFileName,
    DateTime? ScheduledApplyAtUtc,
    DateTime UpdatedAtUtc
);

public record UpdateSettingSaveRequest(
    bool AutoCheckEnabled,
    bool AutoApplyOnPush,
    string? RepoUrl,
    string RepoBranch,
    int CheckIntervalHours,
    string? WebhookUrl
);

public record PublicUpdateBannerDto(
    bool IsPending,
    string CurrentVersion,
    string? PendingVersion,
    DateTime? ScheduledApplyAtUtc,
    int SecondsRemaining
);

[ApiController]
[Route("api/system")]
public class SystemUpdateController(
    AppDbContext db,
    BackupService backupService,
    AuditService auditService,
    IConfiguration configuration) : ControllerBase
{
    public const string CurrentAppVersion = "1.1.0";
    private const int CountdownSeconds = 60;

    private string UpdatesRoot => Path.GetFullPath(
        configuration["Storage:UpdatesPath"]
        ?? Path.Combine(configuration["Storage:DataRoot"] ?? "/app/data", "updates"));

    [HttpGet("update-banner")]
    [Authorize]
    public async Task<ActionResult<PublicUpdateBannerDto>> GetBanner(CancellationToken ct)
    {
        var s = await db.UpdateSettings.FirstOrDefaultAsync(x => x.Id == 1, ct);
        if (s?.ScheduledApplyAtUtc == null)
        {
            return Ok(new PublicUpdateBannerDto(false, CurrentAppVersion, null, null, 0));
        }

        // If watcher already consumed pending.json, clear the stuck pending state automatically
        var pendingJsonPath = Path.Combine(UpdatesRoot, "pending.json");
        if (!System.IO.File.Exists(pendingJsonPath) && s.ScheduledApplyAtUtc.Value <= DateTime.UtcNow)
        {
            await ClearCompletedPendingAsync(s, ct);
            return Ok(new PublicUpdateBannerDto(false, CurrentAppVersion, null, null, 0));
        }

        var remaining = (int)Math.Ceiling((s.ScheduledApplyAtUtc.Value - DateTime.UtcNow).TotalSeconds);
        return Ok(new PublicUpdateBannerDto(
            true,
            CurrentAppVersion,
            s.PendingVersion,
            s.ScheduledApplyAtUtc,
            Math.Max(0, remaining)
        ));
    }

    [HttpGet("update-settings")]
    [Authorize(Roles = UserRoles.Admin)]
    public async Task<ActionResult<UpdateSettingDto>> GetSettings(CancellationToken ct)
    {
        var s = await EnsureSettingAsync(ct);
        var pendingJsonPath = Path.Combine(UpdatesRoot, "pending.json");
        if (s.ScheduledApplyAtUtc != null && !System.IO.File.Exists(pendingJsonPath) && s.ScheduledApplyAtUtc.Value <= DateTime.UtcNow)
        {
            await ClearCompletedPendingAsync(s, ct);
        }
        return Ok(ToDto(s));
    }

    private async Task ClearCompletedPendingAsync(UpdateSetting s, CancellationToken ct)
    {
        var appliedVer = s.PendingVersion ?? CurrentAppVersion;
        s.PendingVersion = null;
        s.PendingFileName = null;
        s.ScheduledApplyAtUtc = null;
        s.CurrentVersion = CurrentAppVersion;
        s.LastCheckedAtUtc = DateTime.UtcNow;
        s.LastStatus = $"Обновление ({appliedVer}) применено. Текущая версия: v{CurrentAppVersion}.";
        s.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
    }

    [HttpPut("update-settings")]
    [Authorize(Roles = UserRoles.Admin)]
    public async Task<ActionResult<UpdateSettingDto>> SaveSettings([FromBody] UpdateSettingSaveRequest req, CancellationToken ct)
    {
        var s = await EnsureSettingAsync(ct);
        s.AutoCheckEnabled = req.AutoCheckEnabled;
        s.AutoApplyOnPush = req.AutoApplyOnPush;
        s.RepoUrl = string.IsNullOrWhiteSpace(req.RepoUrl)
            ? "https://github.com/Dvulik-en/DiffractoBase"
            : req.RepoUrl.Trim().TrimEnd('/');
        s.RepoBranch = string.IsNullOrWhiteSpace(req.RepoBranch) ? "main" : req.RepoBranch.Trim();
        s.CheckIntervalHours = Math.Clamp(req.CheckIntervalHours, 1, 168);
        s.WebhookUrl = string.IsNullOrWhiteSpace(req.WebhookUrl) ? null : req.WebhookUrl.Trim();
        s.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("UpdateSetting", "1", "Update", after: req, ct: ct);

        return Ok(ToDto(s));
    }

    [HttpPost("check-update")]
    [Authorize(Roles = UserRoles.Admin)]
    public async Task<ActionResult<UpdateSettingDto>> CheckNow(CancellationToken ct)
    {
        var s = await EnsureSettingAsync(ct);
        s.CurrentVersion = CurrentAppVersion;
        s.LastCheckedAtUtc = DateTime.UtcNow;

        var repoUrl = string.IsNullOrWhiteSpace(s.RepoUrl)
            ? "https://github.com/Dvulik-en/DiffractoBase"
            : s.RepoUrl.Trim().TrimEnd('/').Replace(".git", "", StringComparison.OrdinalIgnoreCase);

        string statusMsg;
        try
        {
            if (repoUrl.StartsWith("https://github.com/", StringComparison.OrdinalIgnoreCase))
            {
                var ownerRepo = repoUrl["https://github.com/".Length..];
                var rawUrl = $"https://raw.githubusercontent.com/{ownerRepo}/{s.RepoBranch}/version.json";
                using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(6) };
                http.DefaultRequestHeaders.UserAgent.ParseAdd("DiffractoBase/1.1.0");
                var resp = await http.GetAsync(rawUrl, ct);
                if (resp.IsSuccessStatusCode)
                {
                    var json = await resp.Content.ReadAsStringAsync(ct);
                    using var doc = JsonDocument.Parse(json);
                    var remoteVersion = doc.RootElement.TryGetProperty("version", out var v) ? v.GetString() : null;
                    if (!string.IsNullOrWhiteSpace(remoteVersion) && remoteVersion != CurrentAppVersion)
                        statusMsg = $"Доступно обновление на GitHub: v{remoteVersion} (текущая: v{CurrentAppVersion}).";
                    else
                        statusMsg = $"Установлена актуальная версия v{CurrentAppVersion} (ветка {s.RepoBranch}, GitHub проверен).";
                }
                else
                {
                    statusMsg = $"Текущая версия v{CurrentAppVersion}. GitHub ответил {(int)resp.StatusCode} (возможно, приватный репозиторий).";
                }
            }
            else
            {
                statusMsg = $"Актуальная версия v{CurrentAppVersion} (ветка {s.RepoBranch}).";
            }
        }
        catch
        {
            statusMsg = $"Текущая версия v{CurrentAppVersion}. Нет доступа к GitHub из контейнера — используйте загрузку .zip.";
        }

        s.LastStatus = statusMsg;
        s.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("SystemUpdate", "check", "CheckUpdate", after: new { s.RepoUrl, s.RepoBranch, CurrentVersion = CurrentAppVersion, statusMsg }, ct: ct);

        return Ok(ToDto(s));
    }

    [HttpPost("upload-update")]
    [Authorize(Roles = UserRoles.Admin)]
    [RequestSizeLimit(300 * 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = 300 * 1024 * 1024)]
    public async Task<ActionResult<UpdateSettingDto>> UploadUpdate([FromForm] IFormFile file, CancellationToken ct)
    {
        if (file == null || file.Length == 0)
            return BadRequest(new ApiError("VALIDATION_ERROR", "Выберите .zip-архив обновления.", HttpContext.TraceIdentifier));

        var originalName = Path.GetFileName(file.FileName ?? "update.zip");
        if (!originalName.EndsWith(".zip", StringComparison.OrdinalIgnoreCase))
            return BadRequest(new ApiError("VALIDATION_ERROR", "Поддерживаются только архивы формата .zip.", HttpContext.TraceIdentifier));

        Directory.CreateDirectory(UpdatesRoot);
        var pendingZipPath = Path.Combine(UpdatesRoot, "pending.zip");
        var tempZipPath = Path.Combine(UpdatesRoot, $".tmp_{Guid.NewGuid():N}.zip");

        string? detectedVersion = null;
        try
        {
            await using (var fs = new FileStream(tempZipPath, FileMode.Create, FileAccess.Write, FileShare.None, 81920, useAsync: true))
            {
                await file.CopyToAsync(fs, ct);
            }

            // Validate zip archive integrity & guard against Zip Slip / path traversal
            using (var archive = ZipFile.OpenRead(tempZipPath))
            {
                if (archive.Entries.Count == 0)
                    return BadRequest(new ApiError("VALIDATION_ERROR", "Архив пуст.", HttpContext.TraceIdentifier));

                foreach (var entry in archive.Entries)
                {
                    if (entry.FullName.Contains("..") || Path.IsPathRooted(entry.FullName))
                        return BadRequest(new ApiError("INVALID_ARCHIVE", "Архив содержит небезопасные пути.", HttpContext.TraceIdentifier));

                    if (string.Equals(Path.GetFileName(entry.FullName), "version.json", StringComparison.OrdinalIgnoreCase))
                    {
                        await using var es = entry.Open();
                        using var doc = await JsonDocument.ParseAsync(es, cancellationToken: ct);
                        if (doc.RootElement.TryGetProperty("version", out var vProp) && vProp.ValueKind == JsonValueKind.String)
                            detectedVersion = vProp.GetString()?.Trim();
                    }
                }
            }

            System.IO.File.Move(tempZipPath, pendingZipPath, overwrite: true);
        }
        catch (InvalidDataException)
        {
            if (System.IO.File.Exists(tempZipPath)) System.IO.File.Delete(tempZipPath);
            return BadRequest(new ApiError("INVALID_ARCHIVE", "Файл повреждён или не является корректным ZIP-архивом.", HttpContext.TraceIdentifier));
        }
        catch
        {
            if (System.IO.File.Exists(tempZipPath)) System.IO.File.Delete(tempZipPath);
            throw;
        }

        // Create a safety hot backup before scheduling restart/update
        await backupService.RunBackupAsync("pre-update", auditService.GetCurrentUserId(), false, ct);

        var scheduledAt = DateTime.UtcNow.AddSeconds(CountdownSeconds);
        var pendingVersion = string.IsNullOrWhiteSpace(detectedVersion) ? Path.GetFileNameWithoutExtension(originalName) : detectedVersion;

        var s = await EnsureSettingAsync(ct);
        s.PendingVersion = pendingVersion;
        s.PendingFileName = originalName;
        s.ScheduledApplyAtUtc = scheduledAt;
        s.LastStatus = $"Запланировано обновление ({pendingVersion}) на {scheduledAt:HH:mm:ss} UTC (через {CountdownSeconds} сек.)";
        s.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);

        // Write marker file for host watcher script
        var marker = JsonSerializer.Serialize(new
        {
            fileName = "pending.zip",
            originalFileName = originalName,
            version = pendingVersion,
            scheduledApplyAtUtc = scheduledAt
        }, new JsonSerializerOptions { WriteIndented = true });
        await System.IO.File.WriteAllTextAsync(Path.Combine(UpdatesRoot, "pending.json"), marker, ct);

        await auditService.LogAsync("SystemUpdate", "upload", "ScheduleUpdate",
            after: new { originalName, pendingVersion, scheduledAt }, ct: ct);

        return Ok(ToDto(s));
    }

    [HttpPost("cancel-update")]
    [Authorize(Roles = UserRoles.Admin)]
    public async Task<ActionResult<UpdateSettingDto>> CancelUpdate(CancellationToken ct)
    {
        var s = await EnsureSettingAsync(ct);
        var prev = s.PendingVersion;

        s.PendingVersion = null;
        s.PendingFileName = null;
        s.ScheduledApplyAtUtc = null;
        s.LastStatus = $"Запланированное обновление ({prev ?? "—"}) отменено администратором.";
        s.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);

        var pendingZip = Path.Combine(UpdatesRoot, "pending.zip");
        var pendingJson = Path.Combine(UpdatesRoot, "pending.json");
        if (System.IO.File.Exists(pendingJson)) System.IO.File.Delete(pendingJson);
        if (System.IO.File.Exists(pendingZip)) System.IO.File.Delete(pendingZip);

        await auditService.LogAsync("SystemUpdate", "cancel", "CancelUpdate", before: new { prev }, ct: ct);
        return Ok(ToDto(s));
    }

    private async Task<UpdateSetting> EnsureSettingAsync(CancellationToken ct)
    {
        var s = await db.UpdateSettings.FirstOrDefaultAsync(x => x.Id == 1, ct);
        if (s == null)
        {
            s = new UpdateSetting { Id = 1, CurrentVersion = CurrentAppVersion };
            db.UpdateSettings.Add(s);
            await db.SaveChangesAsync(ct);
        }
        return s;
    }

    private static UpdateSettingDto ToDto(UpdateSetting s) => new(
        s.AutoCheckEnabled, s.AutoApplyOnPush, s.RepoUrl, s.RepoBranch, s.CheckIntervalHours,
        s.WebhookUrl, CurrentAppVersion, s.LastCheckedAtUtc, s.LastStatus,
        s.PendingVersion, s.PendingFileName, s.ScheduledApplyAtUtc, s.UpdatedAtUtc);
}
