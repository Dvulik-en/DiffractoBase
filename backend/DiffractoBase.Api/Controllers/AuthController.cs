using DiffractoBase.Api.Data;
using DiffractoBase.Api.Dtos;
using DiffractoBase.Api.Entities;
using DiffractoBase.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace DiffractoBase.Api.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController(
    AppDbContext db,
    JwtTokenService jwtService,
    AuditService auditService,
    IConfiguration configuration) : ControllerBase
{
    private const string RefreshCookieName = "diffractobase_rt";
    private readonly PasswordHasher<User> _hasher = new();

    private bool UseSecureCookie => configuration.GetValue("Auth:CookieSecure", true);
    private int MaxFailedAttempts => Math.Max(3, configuration.GetValue("Auth:MaxFailedAttempts", 5));
    private int LockoutMinutes => Math.Max(1, configuration.GetValue("Auth:LockoutMinutes", 15));

    [HttpPost("register")]
    [AllowAnonymous]
    [EnableRateLimiting("login")]
    public async Task<IActionResult> Register([FromBody] RegisterRequest request, CancellationToken ct)
    {
        var username = request.Username?.Trim() ?? "";
        var fullName = request.FullName?.Trim() ?? "";
        var password = request.Password ?? "";

        if (username.Length < 3 || username.Length > 64)
            return BadRequest(new ApiError("VALIDATION_ERROR", "Логин должен содержать от 3 до 64 символов.", HttpContext.TraceIdentifier));
        if (string.IsNullOrWhiteSpace(fullName))
            return BadRequest(new ApiError("VALIDATION_ERROR", "Укажите имя / ФИО.", HttpContext.TraceIdentifier));
        if (password.Length < 8)
            return BadRequest(new ApiError("VALIDATION_ERROR", "Пароль должен содержать не менее 8 символов.", HttpContext.TraceIdentifier));

        if (await db.Users.AnyAsync(u => u.Username.ToLower() == username.ToLower(), ct))
            return Conflict(new ApiError("DUPLICATE_USER", $"Логин «{username}» уже занят.", HttpContext.TraceIdentifier));

        var user = new User
        {
            Username = username,
            FullName = fullName,
            Email = string.IsNullOrWhiteSpace(request.Email) ? null : request.Email.Trim(),
            Role = UserRoles.Viewer,
            IsActive = false,
            PendingApproval = true,
            TokenVersion = 1,
            CreatedAtUtc = DateTime.UtcNow,
            UpdatedAtUtc = DateTime.UtcNow
        };
        user.PasswordHash = _hasher.HashPassword(user, password);

        db.Users.Add(user);
        await db.SaveChangesAsync(ct);

        await auditService.LogAsync("User", user.Id.ToString(), "RegisterRequest",
            after: new { user.Username, user.FullName, user.Email },
            overrideUserId: user.Id, overrideUsername: user.Username, ct: ct);

        return Ok(new { message = "Заявка на регистрацию отправлена. Ожидайте одобрения администратором." });
    }

    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting("login")]
    public async Task<ActionResult<AuthResponse>> Login([FromBody] LoginRequest request, CancellationToken ct)
    {
        var username = request.Username?.Trim() ?? "";
        var password = request.Password ?? "";
        if (string.IsNullOrWhiteSpace(username) || string.IsNullOrWhiteSpace(password))
            return BadRequest(new ApiError("VALIDATION_ERROR", "Введите логин и пароль.", HttpContext.TraceIdentifier));

        var user = await db.Users.FirstOrDefaultAsync(u => u.Username.ToLower() == username.ToLower(), ct);
        if (user != null && user.PendingApproval)
        {
            return StatusCode(StatusCodes.Status403Forbidden,
                new ApiError("PENDING_APPROVAL", "Ваша заявка ещё не одобрена администратором.", HttpContext.TraceIdentifier));
        }

        if (user == null || !user.IsActive)
        {
            await auditService.LogAsync("Auth", username, "LoginFailed", overrideUsername: username, ct: ct);
            return Unauthorized(new ApiError("INVALID_CREDENTIALS", "Неверный логин или пароль.", HttpContext.TraceIdentifier));
        }

        if (user.LockoutEndUtc.HasValue && user.LockoutEndUtc.Value > DateTime.UtcNow)
        {
            return StatusCode(StatusCodes.Status429TooManyRequests,
                new ApiError("ACCOUNT_LOCKED", $"Учётная запись временно заблокирована до {user.LockoutEndUtc:HH:mm} UTC.", HttpContext.TraceIdentifier));
        }

        var verify = _hasher.VerifyHashedPassword(user, user.PasswordHash, password);
        if (verify == PasswordVerificationResult.Failed)
        {
            user.FailedLoginAttempts++;
            if (user.FailedLoginAttempts >= MaxFailedAttempts)
            {
                user.LockoutEndUtc = DateTime.UtcNow.AddMinutes(LockoutMinutes);
                user.FailedLoginAttempts = 0;
            }
            user.UpdatedAtUtc = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);

            await auditService.LogAsync("Auth", user.Id.ToString(), "LoginFailed", overrideUserId: user.Id, overrideUsername: user.Username, ct: ct);
            return Unauthorized(new ApiError("INVALID_CREDENTIALS", "Неверный логин или пароль.", HttpContext.TraceIdentifier));
        }

        if (verify == PasswordVerificationResult.SuccessRehashNeeded)
        {
            user.PasswordHash = _hasher.HashPassword(user, password);
        }

        user.FailedLoginAttempts = 0;
        user.LockoutEndUtc = null;
        user.UpdatedAtUtc = DateTime.UtcNow;

        var rawRefresh = JwtTokenService.GenerateRefreshToken();
        var refreshHash = JwtTokenService.HashToken(rawRefresh);
        var refreshExpires = DateTime.UtcNow.AddDays(jwtService.RefreshTokenDays);

        db.RefreshSessions.Add(new RefreshSession
        {
            UserId = user.Id,
            TokenHash = refreshHash,
            ExpiresAtUtc = refreshExpires,
            CreatedAtUtc = DateTime.UtcNow,
            CreatedByIp = HttpContext.Connection.RemoteIpAddress?.ToString(),
            UserAgent = Request.Headers.UserAgent.ToString() is { Length: > 240 } ua ? ua[..240] : Request.Headers.UserAgent.ToString()
        });

        await db.SaveChangesAsync(ct);
        SetRefreshCookie(rawRefresh, refreshExpires);

        var (accessToken, accessExpires) = jwtService.CreateAccessToken(user);
        await auditService.LogAsync("Auth", user.Id.ToString(), "Login", overrideUserId: user.Id, overrideUsername: user.Username, ct: ct);

        return Ok(new AuthResponse(accessToken, accessExpires, ToUserDto(user)));
    }

    [HttpPost("refresh")]
    [AllowAnonymous]
    public async Task<ActionResult<AuthResponse>> Refresh(CancellationToken ct)
    {
        if (!Request.Cookies.TryGetValue(RefreshCookieName, out var rawRefresh) || string.IsNullOrWhiteSpace(rawRefresh))
            return Unauthorized(new ApiError("NO_REFRESH_TOKEN", "Сессия истекла. Войдите снова.", HttpContext.TraceIdentifier));

        var hash = JwtTokenService.HashToken(rawRefresh);
        var session = await db.RefreshSessions
            .Include(r => r.User)
            .FirstOrDefaultAsync(r => r.TokenHash == hash, ct);

        if (session == null || !session.IsActive || !session.User.IsActive)
        {
            ClearRefreshCookie();
            return Unauthorized(new ApiError("INVALID_REFRESH_TOKEN", "Сессия недействительна. Войдите снова.", HttpContext.TraceIdentifier));
        }

        // Rotate refresh token
        var newRaw = JwtTokenService.GenerateRefreshToken();
        var newHash = JwtTokenService.HashToken(newRaw);
        var newExpires = DateTime.UtcNow.AddDays(jwtService.RefreshTokenDays);

        session.RevokedAtUtc = DateTime.UtcNow;
        session.ReplacedByTokenHash = newHash;

        db.RefreshSessions.Add(new RefreshSession
        {
            UserId = session.UserId,
            TokenHash = newHash,
            ExpiresAtUtc = newExpires,
            CreatedAtUtc = DateTime.UtcNow,
            CreatedByIp = HttpContext.Connection.RemoteIpAddress?.ToString(),
            UserAgent = Request.Headers.UserAgent.ToString() is { Length: > 240 } ua ? ua[..240] : Request.Headers.UserAgent.ToString()
        });

        await db.SaveChangesAsync(ct);
        SetRefreshCookie(newRaw, newExpires);

        var (accessToken, accessExpires) = jwtService.CreateAccessToken(session.User);
        return Ok(new AuthResponse(accessToken, accessExpires, ToUserDto(session.User)));
    }

    [HttpPost("logout")]
    [AllowAnonymous]
    public async Task<IActionResult> Logout(CancellationToken ct)
    {
        if (Request.Cookies.TryGetValue(RefreshCookieName, out var rawRefresh) && !string.IsNullOrWhiteSpace(rawRefresh))
        {
            var hash = JwtTokenService.HashToken(rawRefresh);
            var session = await db.RefreshSessions.FirstOrDefaultAsync(r => r.TokenHash == hash, ct);
            if (session != null && session.RevokedAtUtc == null)
            {
                session.RevokedAtUtc = DateTime.UtcNow;
                await db.SaveChangesAsync(ct);
                await auditService.LogAsync("Auth", session.UserId.ToString(), "Logout", overrideUserId: session.UserId, ct: ct);
            }
        }

        ClearRefreshCookie();
        return Ok(new { message = "Выход выполнен." });
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<ActionResult<UserDto>> Me(CancellationToken ct)
    {
        var userId = auditService.GetCurrentUserId();
        if (userId == null) return Unauthorized();

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId.Value && u.IsActive, ct);
        if (user == null) return Unauthorized();

        return Ok(ToUserDto(user));
    }

    private void SetRefreshCookie(string value, DateTime expiresAtUtc)
    {
        Response.Cookies.Append(RefreshCookieName, value, new CookieOptions
        {
            HttpOnly = true,
            Secure = UseSecureCookie,
            SameSite = SameSiteMode.Lax,
            Expires = new DateTimeOffset(expiresAtUtc, TimeSpan.Zero),
            Path = "/api/auth"
        });
    }

    private void ClearRefreshCookie()
    {
        Response.Cookies.Delete(RefreshCookieName, new CookieOptions
        {
            HttpOnly = true,
            Secure = UseSecureCookie,
            SameSite = SameSiteMode.Lax,
            Path = "/api/auth"
        });
    }

    public static UserDto ToUserDto(User u) => new(
        u.Id, u.Username, u.FullName, u.Email, u.Role, u.IsActive, u.PendingApproval, u.LockoutEndUtc, u.CreatedAtUtc, u.UpdatedAtUtc);
}
