using DiffractoBase.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DiffractoBase.Api.Controllers;

[ApiController]
[AllowAnonymous]
public class HealthController(AppDbContext db) : ControllerBase
{
    [HttpGet("/health")]
    [HttpGet("/api/health")]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        var canConnect = await db.Database.CanConnectAsync(ct);
        if (!canConnect)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new
            {
                status = "unhealthy",
                database = "disconnected",
                timestampUtc = DateTime.UtcNow
            });
        }

        return Ok(new
        {
            status = "healthy",
            database = "connected",
            timestampUtc = DateTime.UtcNow
        });
    }
}
