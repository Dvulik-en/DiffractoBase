using DiffractoBase.Api.Data;
using DiffractoBase.Api.Dtos;
using DiffractoBase.Api.Entities;
using DiffractoBase.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DiffractoBase.Api.Controllers;

public record DocumentSectionDto(
    int Id,
    string Name,
    string? Description,
    int SortOrder,
    bool IsActive,
    int DocumentsCount
);

public record DocumentSectionSaveRequest(
    string Name,
    string? Description,
    int SortOrder,
    bool IsActive
);

public record DeviceDocumentDto(
    int Id,
    int DeviceId,
    string Category,
    string OriginalFileName,
    string ContentType,
    long SizeBytes,
    string? Note,
    string? UploadedByUsername,
    DateTime UploadedAtUtc
);

[ApiController]
[Authorize]
public class DocumentsController(
    AppDbContext db,
    IConfiguration configuration,
    AuditService auditService) : ControllerBase
{
    private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".csv", ".txt", ".png", ".jpg", ".jpeg", ".webp", ".zip"
    };

    private string DocsRoot => Path.GetFullPath(
        configuration["Storage:DocumentsPath"]
        ?? Path.Combine(configuration["Storage:DataRoot"] ?? "/app/data", "documents"));

    // ---------- Document Sections (Admin manages, everyone reads) ----------
    [HttpGet("api/document-sections")]
    public async Task<ActionResult<IReadOnlyList<DocumentSectionDto>>> ListSections(
        [FromQuery] bool includeInactive = false,
        CancellationToken ct = default)
    {
        var query = db.DocumentSections.AsNoTracking();
        if (!includeInactive) query = query.Where(s => s.IsActive);

        var sections = await query.OrderBy(s => s.SortOrder).ThenBy(s => s.Name).ToListAsync(ct);
        var counts = await db.DeviceDocuments.AsNoTracking()
            .GroupBy(d => d.Category)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);

        return Ok(sections.Select(s => new DocumentSectionDto(
            s.Id, s.Name, s.Description, s.SortOrder, s.IsActive, counts.GetValueOrDefault(s.Name))).ToList());
    }

    [HttpPost("api/document-sections")]
    [Authorize(Roles = UserRoles.Admin)]
    public async Task<ActionResult<DocumentSectionDto>> CreateSection([FromBody] DocumentSectionSaveRequest req, CancellationToken ct)
    {
        var name = req.Name?.Trim() ?? "";
        if (string.IsNullOrWhiteSpace(name))
            return BadRequest(new ApiError("VALIDATION_ERROR", "Название раздела обязательно.", HttpContext.TraceIdentifier));

        var norm = AppDbContext.NormalizeKey(name);
        if (await db.DocumentSections.AnyAsync(s => s.NameNormalized == norm, ct))
            return Conflict(new ApiError("DUPLICATE_NAME", $"Раздел «{name}» уже существует.", HttpContext.TraceIdentifier));

        var section = new DocumentSection
        {
            Name = name,
            NameNormalized = norm,
            Description = req.Description?.Trim(),
            SortOrder = req.SortOrder,
            IsActive = req.IsActive,
            CreatedAtUtc = DateTime.UtcNow
        };
        db.DocumentSections.Add(section);
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("DocumentSection", section.Id.ToString(), "Create", after: new { section.Name }, ct: ct);

        return Ok(new DocumentSectionDto(section.Id, section.Name, section.Description, section.SortOrder, section.IsActive, 0));
    }

    [HttpPut("api/document-sections/{id:int}")]
    [Authorize(Roles = UserRoles.Admin)]
    public async Task<ActionResult<DocumentSectionDto>> UpdateSection(int id, [FromBody] DocumentSectionSaveRequest req, CancellationToken ct)
    {
        var section = await db.DocumentSections.FindAsync([id], ct);
        if (section == null) return NotFound();

        var name = req.Name?.Trim() ?? "";
        if (string.IsNullOrWhiteSpace(name))
            return BadRequest(new ApiError("VALIDATION_ERROR", "Название раздела обязательно.", HttpContext.TraceIdentifier));

        var norm = AppDbContext.NormalizeKey(name);
        if (await db.DocumentSections.AnyAsync(s => s.Id != id && s.NameNormalized == norm, ct))
            return Conflict(new ApiError("DUPLICATE_NAME", $"Раздел «{name}» уже существует.", HttpContext.TraceIdentifier));

        var oldName = section.Name;
        section.Name = name;
        section.NameNormalized = norm;
        section.Description = req.Description?.Trim();
        section.SortOrder = req.SortOrder;
        section.IsActive = req.IsActive;

        // Keep existing documents linked under renamed section
        if (oldName != name)
        {
            var docs = await db.DeviceDocuments.Where(d => d.Category == oldName).ToListAsync(ct);
            foreach (var doc in docs) doc.Category = name;
        }

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("DocumentSection", section.Id.ToString(), "Update",
            before: new { Name = oldName }, after: new { section.Name, section.IsActive }, ct: ct);

        var count = await db.DeviceDocuments.CountAsync(d => d.Category == section.Name, ct);
        return Ok(new DocumentSectionDto(section.Id, section.Name, section.Description, section.SortOrder, section.IsActive, count));
    }

    [HttpDelete("api/document-sections/{id:int}")]
    [Authorize(Roles = UserRoles.Admin)]
    public async Task<IActionResult> DeleteSection(int id, CancellationToken ct)
    {
        var section = await db.DocumentSections.FindAsync([id], ct);
        if (section == null) return NotFound();

        var hasDocs = await db.DeviceDocuments.AnyAsync(d => d.Category == section.Name, ct);
        if (hasDocs)
        {
            section.IsActive = false;
            await db.SaveChangesAsync(ct);
            await auditService.LogAsync("DocumentSection", section.Id.ToString(), "Archive", after: new { section.Name }, ct: ct);
            return Ok(new { message = "В разделе есть файлы — раздел переведён в архив." });
        }

        db.DocumentSections.Remove(section);
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("DocumentSection", id.ToString(), "Delete", before: new { section.Name }, ct: ct);
        return Ok(new { message = "Раздел удалён." });
    }

    [HttpGet("api/devices/{deviceId:int}/documents")]
    public async Task<ActionResult<IReadOnlyList<DeviceDocumentDto>>> ListByDevice(int deviceId, CancellationToken ct)
    {
        var items = await db.DeviceDocuments.AsNoTracking()
            .Where(d => d.DeviceId == deviceId)
            .OrderByDescending(d => d.UploadedAtUtc)
            .Select(d => new DeviceDocumentDto(
                d.Id, d.DeviceId, d.Category, d.OriginalFileName,
                d.ContentType, d.SizeBytes, d.Note, d.UploadedByUsername, d.UploadedAtUtc))
            .ToListAsync(ct);

        return Ok(items);
    }

    [HttpPost("api/devices/{deviceId:int}/documents")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    [RequestSizeLimit(25 * 1024 * 1024)]
    public async Task<ActionResult<DeviceDocumentDto>> Upload(
        int deviceId,
        [FromForm] IFormFile file,
        [FromForm] string category = DocumentCategories.Other,
        [FromForm] string? note = null,
        CancellationToken ct = default)
    {
        var device = await db.Devices.FindAsync([deviceId], ct);
        if (device == null || device.DeletedAtUtc != null)
            return NotFound(new ApiError("NOT_FOUND", "Прибор не найден.", HttpContext.TraceIdentifier));

        if (file == null || file.Length == 0)
            return BadRequest(new ApiError("VALIDATION_ERROR", "Файл не выбран или пуст.", HttpContext.TraceIdentifier));

        if (file.Length > 25 * 1024 * 1024)
            return BadRequest(new ApiError("VALIDATION_ERROR", "Максимальный размер документа — 25 МБ.", HttpContext.TraceIdentifier));

        var originalName = Path.GetFileName(file.FileName ?? "document");
        var ext = Path.GetExtension(originalName);
        if (!AllowedExtensions.Contains(ext))
            return BadRequest(new ApiError("VALIDATION_ERROR", $"Недопустимый тип файла ({ext}).", HttpContext.TraceIdentifier));

        Directory.CreateDirectory(DocsRoot);
        var storageKey = $"{Guid.NewGuid():N}{ext.ToLowerInvariant()}";
        var fullPath = ResolveSafePath(storageKey);

        await using (var fs = System.IO.File.Create(fullPath))
        {
            await file.CopyToAsync(fs, ct);
        }

        var safeCategory = string.IsNullOrWhiteSpace(category) ? DocumentCategories.Other : category.Trim();
        var doc = new DeviceDocument
        {
            DeviceId = deviceId,
            Category = safeCategory.Length > 80 ? safeCategory[..80] : safeCategory,
            OriginalFileName = originalName.Length > 240 ? originalName[..240] : originalName,
            StorageKey = storageKey,
            ContentType = string.IsNullOrWhiteSpace(file.ContentType) ? "application/octet-stream" : file.ContentType,
            SizeBytes = file.Length,
            Note = note?.Trim(),
            UploadedByUserId = auditService.GetCurrentUserId(),
            UploadedByUsername = auditService.GetCurrentUsername(),
            UploadedAtUtc = DateTime.UtcNow
        };

        db.DeviceDocuments.Add(doc);
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("Device", deviceId.ToString(), "UploadDocument",
            after: new { doc.Category, doc.OriginalFileName, doc.SizeBytes }, ct: ct);

        return Ok(new DeviceDocumentDto(
            doc.Id, doc.DeviceId, doc.Category, doc.OriginalFileName,
            doc.ContentType, doc.SizeBytes, doc.Note, doc.UploadedByUsername, doc.UploadedAtUtc));
    }

    [HttpGet("api/documents/{docId:int}/download")]
    public async Task<IActionResult> Download(int docId, CancellationToken ct)
    {
        var doc = await db.DeviceDocuments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == docId, ct);
        if (doc == null) return NotFound(new ApiError("NOT_FOUND", "Документ не найден.", HttpContext.TraceIdentifier));

        var fullPath = ResolveSafePath(doc.StorageKey);
        if (!System.IO.File.Exists(fullPath))
            return NotFound(new ApiError("NOT_FOUND", "Файл документа отсутствует на диске.", HttpContext.TraceIdentifier));

        return PhysicalFile(fullPath, doc.ContentType, doc.OriginalFileName);
    }

    [HttpDelete("api/documents/{docId:int}")]
    [Authorize(Roles = $"{UserRoles.Editor},{UserRoles.Admin}")]
    public async Task<IActionResult> Delete(int docId, CancellationToken ct)
    {
        var doc = await db.DeviceDocuments.FirstOrDefaultAsync(d => d.Id == docId, ct);
        if (doc == null) return NotFound();

        try
        {
            var fullPath = ResolveSafePath(doc.StorageKey);
            if (System.IO.File.Exists(fullPath))
                System.IO.File.Delete(fullPath);
        }
        catch { }

        var deviceId = doc.DeviceId;
        var fileName = doc.OriginalFileName;
        db.DeviceDocuments.Remove(doc);
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("Device", deviceId.ToString(), "DeleteDocument",
            before: new { fileName, doc.Category }, ct: ct);

        return Ok(new { message = "Документ удалён." });
    }

    private string ResolveSafePath(string storageKey)
    {
        if (string.IsNullOrWhiteSpace(storageKey) || storageKey.Contains("..") || storageKey.Contains('/') || storageKey.Contains('\\'))
            throw new ArgumentException("Недопустимый ключ документа.");

        var full = Path.GetFullPath(Path.Combine(DocsRoot, storageKey));
        if (!full.StartsWith(DocsRoot, StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Обнаружена попытка path traversal.");

        return full;
    }
}
