using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using DiffractoBase.Api.Entities;
using Microsoft.IdentityModel.Tokens;

namespace DiffractoBase.Api.Services;

public class JwtTokenService(IConfiguration configuration)
{
    public string Issuer => configuration["Jwt:Issuer"] ?? "DiffractoBase";
    public string Audience => configuration["Jwt:Audience"] ?? "DiffractoBase.Client";
    public int AccessTokenMinutes => Math.Max(5, configuration.GetValue("Jwt:AccessTokenMinutes", 15));
    public int RefreshTokenDays => Math.Max(1, configuration.GetValue("Jwt:RefreshTokenDays", 14));

    public SymmetricSecurityKey GetSigningKey()
    {
        var raw = configuration["JWT_SIGNING_KEY"] ?? configuration["Jwt:SigningKey"];
        if (string.IsNullOrWhiteSpace(raw) || raw.Length < 32)
        {
            throw new InvalidOperationException("JWT signing key must be configured via JWT_SIGNING_KEY or Jwt:SigningKey and be at least 32 characters long.");
        }
        return new SymmetricSecurityKey(Encoding.UTF8.GetBytes(raw));
    }

    public (string Token, DateTime ExpiresAtUtc) CreateAccessToken(User user)
    {
        var now = DateTime.UtcNow;
        var expires = now.AddMinutes(AccessTokenMinutes);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(ClaimTypes.Name, user.Username),
            new("fullName", user.FullName),
            new(ClaimTypes.Role, user.Role),
            new("tv", user.TokenVersion.ToString()),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString("N"))
        };

        var credentials = new SigningCredentials(GetSigningKey(), SecurityAlgorithms.HmacSha256);
        var jwt = new JwtSecurityToken(
            issuer: Issuer,
            audience: Audience,
            claims: claims,
            notBefore: now,
            expires: expires,
            signingCredentials: credentials);

        return (new JwtSecurityTokenHandler().WriteToken(jwt), expires);
    }

    public static string GenerateRefreshToken()
    {
        var bytes = RandomNumberGenerator.GetBytes(48);
        return Convert.ToBase64String(bytes)
            .Replace("+", "-")
            .Replace("/", "_")
            .TrimEnd('=');
    }

    public static string HashToken(string rawToken)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(rawToken));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }
}
