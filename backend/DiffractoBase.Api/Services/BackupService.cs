using System.IO.Compression;
using DiffractoBase.Api.Data;
using DiffractoBase.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace DiffractoBase.Api.Services;

public class BackupService(
    IServiceScopeFactory scopeFactory,
    IConfiguration configuration,
    ILogger<BackupService> logger) : BackgroundService
{
    private readonly SemaphoreSlim _lock = new(1, 1);

    public string BackupRoot => Path.GetFullPath(configuration["Storage:BackupPath"] ?? "/app/data/backups");
    public string GlbRoot => Path.GetFullPath(configuration["Storage:GlbPath"] ?? "/app/data/assets/glb");

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Initial short delay to allow migrations/seed to complete
        await Task.Delay(TimeSpan.FromSeconds(20), stoppingToken);

        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(15));
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await CheckAndRunScheduledBackupAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Error in scheduled backup loop");
            }

            try
            {
                await timer.WaitForNextTickAsync(stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }

    private async Task CheckAndRunScheduledBackupAsync(CancellationToken ct)
    {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var settings = await db.BackupSettings.FirstOrDefaultAsync(b => b.Id == 1, ct);
        if (settings == null || !settings.AutoBackupEnabled) return;

        var lastRun = await db.BackupRuns
            .Where(r => r.Kind == "database" && r.Status == "success")
            .OrderByDescending(r => r.FinishedAtUtc)
            .FirstOrDefaultAsync(ct);

        var interval = TimeSpan.FromHours(Math.Max(1, settings.IntervalHours));
        if (lastRun == null || DateTime.UtcNow - lastRun.FinishedAtUtc >= interval)
        {
            await RunBackupAsync("scheduled", null, settings.IncludeGlbAssets, ct);
        }
    }

    public async Task<IReadOnlyList<BackupRun>> RunBackupAsync(
        string trigger,
        int? userId,
        bool? includeGlbOverride = null,
        CancellationToken ct = default)
    {
        await _lock.WaitAsync(ct);
        var results = new List<BackupRun>();
        try
        {
            Directory.CreateDirectory(BackupRoot);
            using var scope = scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var settings = await db.BackupSettings.FirstOrDefaultAsync(b => b.Id == 1, ct) ?? new BackupSetting();
            var includeGlb = includeGlbOverride ?? settings.IncludeGlbAssets;

            var stamp = DateTime.UtcNow.ToString("yyyyMMdd_HHmmss");
            var dbFileName = $"diffractobase_{stamp}.db";
            var dbTargetPath = Path.Combine(BackupRoot, dbFileName);

            var dbRun = new BackupRun
            {
                FileName = dbFileName,
                Kind = "database",
                Trigger = trigger,
                Status = "success",
                StartedAtUtc = DateTime.UtcNow,
                TriggeredByUserId = userId
            };

            try
            {
                if (db.Database.IsSqlite())
                {
                    var escaped = dbTargetPath.Replace("'", "''");
#pragma warning disable EF1002
                    await db.Database.ExecuteSqlRawAsync($"VACUUM INTO '{escaped}'", ct);
#pragma warning restore EF1002
                    var fi = new FileInfo(dbTargetPath);
                    dbRun.SizeBytes = fi.Exists ? fi.Length : 0;
                    dbRun.Status = "success";
                    logger.LogInformation("SQLite hot backup created: {FileName} ({Size} bytes)", dbFileName, dbRun.SizeBytes);
                }
                else
                {
                    // PostgreSQL uses external pg_dump / volume snapshots
                    dbRun.FileName = $"postgres_managed_{stamp}.info";
                    dbRun.SizeBytes = 0;
                    dbRun.Status = "success";
                    dbRun.ErrorMessage = "БД работает на PostgreSQL — используйте pg_dump / бэкап тома postgres_data.";
                }
            }
            catch (Exception ex)
            {
                dbRun.Status = "failed";
                dbRun.ErrorMessage = ex.Message;
                logger.LogError(ex, "SQLite backup failed");
            }
            finally
            {
                dbRun.FinishedAtUtc = DateTime.UtcNow;
                db.BackupRuns.Add(dbRun);
                await db.SaveChangesAsync(ct);
                results.Add(dbRun);
            }

            if (includeGlb && Directory.Exists(GlbRoot))
            {
                var files = Directory.GetFiles(GlbRoot, "*", SearchOption.TopDirectoryOnly);
                if (files.Length > 0)
                {
                    var assetsFileName = $"glb_assets_{stamp}.zip";
                    var assetsTargetPath = Path.Combine(BackupRoot, assetsFileName);
                    var assetsRun = new BackupRun
                    {
                        FileName = assetsFileName,
                        Kind = "assets",
                        Trigger = trigger,
                        Status = "success",
                        StartedAtUtc = DateTime.UtcNow,
                        TriggeredByUserId = userId
                    };

                    try
                    {
                        using (var archive = ZipFile.Open(assetsTargetPath, ZipArchiveMode.Create))
                        {
                            foreach (var file in files)
                            {
                                archive.CreateEntryFromFile(file, Path.GetFileName(file), CompressionLevel.Fastest);
                            }
                        }
                        var fi = new FileInfo(assetsTargetPath);
                        assetsRun.SizeBytes = fi.Exists ? fi.Length : 0;
                        logger.LogInformation("GLB assets backup created: {FileName} ({Size} bytes)", assetsFileName, assetsRun.SizeBytes);
                    }
                    catch (Exception ex)
                    {
                        assetsRun.Status = "failed";
                        assetsRun.ErrorMessage = ex.Message;
                        logger.LogError(ex, "GLB assets backup failed");
                    }
                    finally
                    {
                        assetsRun.FinishedAtUtc = DateTime.UtcNow;
                        db.BackupRuns.Add(assetsRun);
                        await db.SaveChangesAsync(ct);
                        results.Add(assetsRun);
                    }
                }
            }

            await ApplyRetentionAsync(db, settings.RetentionDays, ct);
        }
        finally
        {
            _lock.Release();
        }

        return results;
    }

    private async Task ApplyRetentionAsync(AppDbContext db, int retentionDays, CancellationToken ct)
    {
        if (retentionDays <= 0) return;
        var cutoff = DateTime.UtcNow.AddDays(-retentionDays);
        var oldRuns = await db.BackupRuns.Where(r => r.FinishedAtUtc < cutoff).ToListAsync(ct);
        foreach (var run in oldRuns)
        {
            try
            {
                var safePath = ResolveBackupPath(run.FileName);
                if (File.Exists(safePath))
                    File.Delete(safePath);
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Failed to delete expired backup file {FileName}", run.FileName);
            }
        }
    }

    public string ResolveBackupPath(string fileName)
    {
        if (string.IsNullOrWhiteSpace(fileName) ||
            fileName.Contains("..") ||
            fileName.Contains('/') ||
            fileName.Contains('\\'))
        {
            throw new ArgumentException("Недопустимое имя файла бэкапа.");
        }

        var full = Path.GetFullPath(Path.Combine(BackupRoot, fileName));
        if (!full.StartsWith(BackupRoot, StringComparison.OrdinalIgnoreCase))
        {
            throw new ArgumentException("Обнаружена попытка path traversal.");
        }
        return full;
    }
}
