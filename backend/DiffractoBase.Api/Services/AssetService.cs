using System.Security.Cryptography;
using DiffractoBase.Api.Data;
using DiffractoBase.Api.Dtos;
using DiffractoBase.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace DiffractoBase.Api.Services;

public class AssetService(AppDbContext db, IConfiguration configuration, ILogger<AssetService> logger)
{
    private static readonly byte[] GlbMagic = [0x67, 0x6C, 0x54, 0x46]; // "glTF" (0x46546C67 LE)
    private static readonly HashSet<string> AllowedImageExt = new(StringComparer.OrdinalIgnoreCase) { ".png", ".webp", ".jpg", ".jpeg" };

    public string GlbRoot => Path.GetFullPath(configuration["Storage:GlbPath"] ?? "/app/data/assets/glb");
    public long MaxGlbBytes => Math.Max(1, configuration.GetValue("Storage:MaxGlbSizeMb", 250)) * 1024L * 1024L;

    public static AssetDto? ToDto(Asset? asset)
    {
        if (asset == null) return null;
        return new AssetDto(
            asset.Id,
            asset.EntityType,
            asset.EntityId,
            asset.Kind,
            asset.OriginalFileName,
            $"/assets/glb/{asset.StorageKey}",
            asset.ContentType,
            asset.Sha256,
            asset.SizeBytes,
            asset.CameraPresetJson,
            asset.UploadedAtUtc
        );
    }

    public async Task<Asset> SaveAssetAsync(
        IFormFile file,
        string entityType,
        int? entityId,
        string kind,
        int? userId,
        CancellationToken ct = default)
    {
        if (file == null || file.Length == 0)
            throw new ArgumentException("Файл не выбран или пуст.");

        if (file.Length > MaxGlbBytes)
            throw new ArgumentException($"Размер файла превышает допустимый лимит {MaxGlbBytes / (1024 * 1024)} МБ.");

        kind = kind.Trim().ToLowerInvariant();
        if (kind is not ("glb" or "poster"))
            throw new ArgumentException("Неподдерживаемый тип ассета (ожидается glb или poster).");

        var originalName = Path.GetFileName(file.FileName ?? "file");
        var ext = Path.GetExtension(originalName);

        string contentType;
        if (kind == "glb")
        {
            if (!string.Equals(ext, ".glb", StringComparison.OrdinalIgnoreCase))
                throw new ArgumentException("Допустимы только файлы формата .glb.");
            contentType = "model/gltf-binary";
        }
        else
        {
            if (!AllowedImageExt.Contains(ext))
                throw new ArgumentException("Допустимы только изображения .webp, .png, .jpg.");
            contentType = ext.ToLowerInvariant() switch
            {
                ".png" => "image/png",
                ".webp" => "image/webp",
                _ => "image/jpeg"
            };
        }

        Directory.CreateDirectory(GlbRoot);
        var tempPath = Path.Combine(GlbRoot, $".tmp_{Guid.NewGuid():N}");
        string sha256;
        long totalBytes = 0;

        try
        {
            // Stream directly to disk while computing SHA-256 and checking glTF magic header
            using var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            var header = new byte[12];
            int headerRead = 0;

            await using (var src = file.OpenReadStream())
            await using (var dst = new FileStream(tempPath, FileMode.Create, FileAccess.Write, FileShare.None, 81920, useAsync: true))
            {
                var buffer = new byte[81920];
                int read;
                while ((read = await src.ReadAsync(buffer, ct)) > 0)
                {
                    if (headerRead < 12)
                    {
                        var need = Math.Min(12 - headerRead, read);
                        Array.Copy(buffer, 0, header, headerRead, need);
                        headerRead += need;
                    }
                    sha.AppendData(buffer, 0, read);
                    await dst.WriteAsync(buffer.AsMemory(0, read), ct);
                    totalBytes += read;
                }
            }

            if (kind == "glb" && (headerRead < 12 || !header[..4].SequenceEqual(GlbMagic)))
            {
                throw new ArgumentException("Файл не прошёл проверку заголовка glTF (ожидается бинарный .glb).");
            }

            sha256 = Convert.ToHexString(sha.GetHashAndReset()).ToLowerInvariant();

            // Deduplication by SHA-256 + kind
            var existing = await db.Assets.FirstOrDefaultAsync(a => a.Sha256 == sha256 && a.Kind == kind, ct);
            if (existing != null)
            {
                var existingPath = ResolveSafePath(existing.StorageKey);
                if (File.Exists(existingPath))
                {
                    File.Delete(tempPath);
                    logger.LogInformation("Deduplicated asset upload {Kind} sha256={Sha256}", kind, sha256);
                    return existing;
                }
            }

            var safeExt = ext.ToLowerInvariant();
            var storageKey = $"{sha256}{safeExt}";
            var fullPath = ResolveSafePath(storageKey);

            if (File.Exists(fullPath))
                File.Delete(tempPath);
            else
                File.Move(tempPath, fullPath, overwrite: true);

            var asset = new Asset
            {
                EntityType = entityType,
                EntityId = entityId,
                Kind = kind,
                OriginalFileName = originalName.Length > 200 ? originalName[..200] : originalName,
                StorageKey = storageKey,
                ContentType = contentType,
                Sha256 = sha256,
                SizeBytes = totalBytes,
                UploadedAtUtc = DateTime.UtcNow,
                UploadedByUserId = userId
            };

            db.Assets.Add(asset);
            await db.SaveChangesAsync(ct);
            return asset;
        }
        catch
        {
            if (File.Exists(tempPath))
            {
                try { File.Delete(tempPath); } catch { }
            }
            throw;
        }
    }

    public string ResolveSafePath(string storageKey)
    {
        if (string.IsNullOrWhiteSpace(storageKey) ||
            storageKey.Contains("..") ||
            storageKey.Contains('/') ||
            storageKey.Contains('\\'))
        {
            throw new ArgumentException("Недопустимый ключ файла.");
        }

        var combined = Path.GetFullPath(Path.Combine(GlbRoot, storageKey));
        if (!combined.StartsWith(GlbRoot, StringComparison.OrdinalIgnoreCase))
        {
            throw new ArgumentException("Обнаружена попытка path traversal.");
        }
        return combined;
    }
}
