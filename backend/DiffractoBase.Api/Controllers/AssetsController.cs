using DiffractoBase.Api.Data;
using DiffractoBase.Api.Dtos;
using DiffractoBase.Api.Entities;
using DiffractoBase.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DiffractoBase.Api.Controllers;

[ApiController]
[Route("api/assets")]
[Authorize]
public class AssetsController(AppDbContext db, AssetService assetService, AuditService auditService) : ControllerBase
{
    [HttpPost("upload")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    [RequestSizeLimit(260 * 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = 260 * 1024 * 1024)]
    public async Task<ActionResult<AssetDto>> Upload(
        [FromForm] IFormFile file,
        [FromForm] string entityType,
        [FromForm] int entityId,
        [FromForm] string kind = "glb",
        [FromForm] bool setAsModelDefault = false,
        CancellationToken ct = default)
    {
        var userId = auditService.GetCurrentUserId();
        var asset = await assetService.SaveAssetAsync(file, entityType, entityId, kind, userId, ct);

        switch (entityType.Trim().ToLowerInvariant())
        {
            case "device":
                var device = await db.Devices.Include(d => d.Model).FirstOrDefaultAsync(d => d.Id == entityId, ct);
                if (device == null) return NotFound(new ApiError("NOT_FOUND", "Прибор не найден."));
                if (kind == "glb") device.GlbAssetId = asset.Id;
                else device.PosterAssetId = asset.Id;
                device.UpdatedAtUtc = DateTime.UtcNow;
                device.Version++;

                // Remember as default 3D model / poster for this DeviceModel so all new cards auto-inherit it
                if (setAsModelDefault && device.Model != null)
                {
                    if (kind == "glb") device.Model.DefaultGlbAssetId = asset.Id;
                    else device.Model.DefaultPosterAssetId = asset.Id;
                    device.Model.UpdatedAtUtc = DateTime.UtcNow;
                }
                break;

            case "accessory":
                var acc = await db.Accessories.FindAsync([entityId], ct);
                if (acc == null) return NotFound(new ApiError("NOT_FOUND", "Аксессуар не найден."));
                if (kind == "glb") acc.GlbAssetId = asset.Id;
                else acc.PosterAssetId = asset.Id;
                acc.UpdatedAtUtc = DateTime.UtcNow;
                acc.Version++;
                break;

            case "devicemodel":
            case "model":
                var model = await db.DeviceModels.FindAsync([entityId], ct);
                if (model == null) return NotFound(new ApiError("NOT_FOUND", "Модель не найдена."));
                if (kind == "glb") model.DefaultGlbAssetId = asset.Id;
                else model.DefaultPosterAssetId = asset.Id;
                model.UpdatedAtUtc = DateTime.UtcNow;
                break;

            default:
                return BadRequest(new ApiError("INVALID_ENTITY_TYPE", "Неподдерживаемый тип сущности."));
        }

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync(entityType, entityId.ToString(), "UploadAsset",
            after: new { asset.Id, asset.Kind, asset.OriginalFileName, asset.Sha256, asset.SizeBytes, setAsModelDefault }, ct: ct);

        return Ok(AssetService.ToDto(asset));
    }

    [HttpGet("/assets/glb/{storageKey}")]
    [AllowAnonymous]
    public IActionResult Serve(string storageKey)
    {
        var fullPath = assetService.ResolveSafePath(storageKey);
        if (!System.IO.File.Exists(fullPath)) return NotFound();

        var ext = Path.GetExtension(fullPath).ToLowerInvariant();
        var contentType = ext switch
        {
            ".glb" => "model/gltf-binary",
            ".webp" => "image/webp",
            ".png" => "image/png",
            ".jpg" or ".jpeg" => "image/jpeg",
            _ => "application/octet-stream"
        };

        // Storage keys are content-addressed SHA-256 hashes, so aggressive immutable caching is safe & instant
        Response.Headers.CacheControl = "public, max-age=31536000, immutable";
        Response.Headers.ETag = $"\"{Path.GetFileNameWithoutExtension(storageKey)}\"";
        return PhysicalFile(fullPath, contentType, enableRangeProcessing: true);
    }
}
