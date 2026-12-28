using DiffractoBase.Api.Data;
using DiffractoBase.Api.Dtos;
using DiffractoBase.Api.Entities;
using DiffractoBase.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DiffractoBase.Api.Controllers;

[ApiController]
[Route("api/users")]
[Authorize(Roles = UserRoles.Admin)]
public class UsersController(AppDbContext db, AuditService auditService) : ControllerBase
{
    private readonly PasswordHasher<User> _hasher = new();

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<UserDto>>> List(CancellationToken ct)
    {
        var users = await db.Users.AsNoTracking().OrderBy(u => u.Username).ToListAsync(ct);
        return Ok(users.Select(AuthController.ToUserDto).ToList());
    }

    [HttpPost]
    public async Task<ActionResult<UserDto>> Create([FromBody] CreateUserRequest req, CancellationToken ct)
    {
        var username = req.Username?.Trim() ?? "";
        if (string.IsNullOrWhiteSpace(username) || string.IsNullOrWhiteSpace(req.Password) || req.Password.Length < 8)
            return BadRequest(new ApiError("VALIDATION_ERROR", "Укажите логин и пароль (не менее 8 символов).", HttpContext.TraceIdentifier));

        if (!UserRoles.All.Contains(req.Role))
            return BadRequest(new ApiError("INVALID_ROLE", "Недопустимая роль пользователя.", HttpContext.TraceIdentifier));

        if (await db.Users.AnyAsync(u => u.Username.ToLower() == username.ToLower(), ct))
            return Conflict(new ApiError("DUPLICATE_USER", $"Пользователь «{username}» уже существует.", HttpContext.TraceIdentifier));

        var user = new User
        {
            Username = username,
            FullName = string.IsNullOrWhiteSpace(req.FullName) ? username : req.FullName.Trim(),
            Email = req.Email?.Trim(),
            Role = req.Role,
            IsActive = true,
            TokenVersion = 1,
            CreatedAtUtc = DateTime.UtcNow,
            UpdatedAtUtc = DateTime.UtcNow
        };
        user.PasswordHash = _hasher.HashPassword(user, req.Password);

        db.Users.Add(user);
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("User", user.Id.ToString(), "Create", after: new { user.Username, user.FullName, user.Role }, ct: ct);

        return Ok(AuthController.ToUserDto(user));
    }

    [HttpPut("{id:int}")]
    public async Task<ActionResult<UserDto>> Update(int id, [FromBody] UpdateUserRequest req, CancellationToken ct)
    {
        var user = await db.Users.FindAsync([id], ct);
        if (user == null) return NotFound();

        if (!UserRoles.All.Contains(req.Role))
            return BadRequest(new ApiError("INVALID_ROLE", "Недопустимая роль пользователя.", HttpContext.TraceIdentifier));

        var before = new { user.FullName, user.Email, user.Role, user.IsActive };
        user.FullName = req.FullName?.Trim() ?? user.FullName;
        user.Email = req.Email?.Trim();
        user.Role = req.Role;
        user.IsActive = req.IsActive;
        user.UpdatedAtUtc = DateTime.UtcNow;

        if (!user.IsActive || before.Role != user.Role)
            user.TokenVersion++;

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("User", user.Id.ToString(), "Update", before: before, after: new { user.FullName, user.Email, user.Role, user.IsActive }, ct: ct);

        return Ok(AuthController.ToUserDto(user));
    }

    [HttpPost("{id:int}/reset-password")]
    public async Task<IActionResult> ResetPassword(int id, [FromBody] ResetPasswordRequest req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.NewPassword) || req.NewPassword.Length < 8)
            return BadRequest(new ApiError("VALIDATION_ERROR", "Новый пароль должен быть не менее 8 символов.", HttpContext.TraceIdentifier));

        var user = await db.Users.Include(u => u.RefreshSessions).FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user == null) return NotFound();

        user.PasswordHash = _hasher.HashPassword(user, req.NewPassword);
        user.TokenVersion++;
        user.FailedLoginAttempts = 0;
        user.LockoutEndUtc = null;
        user.UpdatedAtUtc = DateTime.UtcNow;

        foreach (var s in user.RefreshSessions.Where(r => r.RevokedAtUtc == null))
            s.RevokedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("User", user.Id.ToString(), "ResetPassword", ct: ct);

        return Ok(new { message = "Пароль обновлён, активные сессии отозваны." });
    }

    [HttpPost("{id:int}/revoke-sessions")]
    public async Task<IActionResult> RevokeSessions(int id, CancellationToken ct)
    {
        var user = await db.Users.Include(u => u.RefreshSessions).FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user == null) return NotFound();

        user.TokenVersion++;
        foreach (var s in user.RefreshSessions.Where(r => r.RevokedAtUtc == null))
            s.RevokedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("User", user.Id.ToString(), "RevokeSessions", ct: ct);
        return Ok(new { message = "Все сессии пользователя отозваны." });
    }

    [HttpPost("{id:int}/approve")]
    public async Task<ActionResult<UserDto>> Approve(int id, [FromBody] ApproveUserRequest req, CancellationToken ct)
    {
        if (!UserRoles.All.Contains(req.Role))
            return BadRequest(new ApiError("INVALID_ROLE", "Выберите допустимую роль: Viewer, Editor или Admin.", HttpContext.TraceIdentifier));

        var user = await db.Users.FindAsync([id], ct);
        if (user == null) return NotFound();

        user.PendingApproval = false;
        user.IsActive = true;
        user.Role = req.Role;
        user.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("User", user.Id.ToString(), "ApproveRegistration",
            after: new { user.Username, user.Role }, ct: ct);

        return Ok(AuthController.ToUserDto(user));
    }

    [HttpDelete("{id:int}/reject")]
    public async Task<IActionResult> Reject(int id, CancellationToken ct)
    {
        var user = await db.Users.FindAsync([id], ct);
        if (user == null) return NotFound();
        if (!user.PendingApproval)
            return BadRequest(new ApiError("INVALID_OPERATION", "Можно отклонить только заявку, ожидающую одобрения.", HttpContext.TraceIdentifier));

        var username = user.Username;
        db.Users.Remove(user);
        await db.SaveChangesAsync(ct);
        await auditService.LogAsync("User", id.ToString(), "RejectRegistration", before: new { username }, ct: ct);

        return Ok(new { message = "Заявка отклонена и удалена." });
    }
}
