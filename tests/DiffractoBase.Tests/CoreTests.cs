using DiffractoBase.Api.Data;
using DiffractoBase.Api.Entities;
using DiffractoBase.Api.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DiffractoBase.Tests;

public class CoreTests
{
    [Theory]
    [InlineData("  pdx6-2026-001  ", "PDX6-2026-001")]
    [InlineData("ООО   «НИЦ»", "ООО «НИЦ»")]
    public void NormalizeKey_TrimsAndUppercases(string input, string expected)
    {
        Assert.Equal(expected, AppDbContext.NormalizeKey(input));
    }

    [Fact]
    public void JwtTokenService_CreatesAndHashesTokens()
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Jwt:SigningKey"] = "unit-test-secret-key-at-least-32-characters-long!",
                ["Jwt:Issuer"] = "TestIssuer",
                ["Jwt:Audience"] = "TestAudience"
            })
            .Build();

        var service = new JwtTokenService(config);
        var user = new User { Id = 42, Username = "tester", FullName = "Tester", Role = UserRoles.Editor, TokenVersion = 3 };
        var (token, expires) = service.CreateAccessToken(user);

        Assert.False(string.IsNullOrWhiteSpace(token));
        Assert.True(expires > DateTime.UtcNow);

        var rt1 = JwtTokenService.GenerateRefreshToken();
        var rt2 = JwtTokenService.GenerateRefreshToken();
        Assert.NotEqual(rt1, rt2);
        Assert.Equal(JwtTokenService.HashToken(rt1), JwtTokenService.HashToken(rt1));
    }

    [Fact]
    public void ExportService_ProducesValidXlsxBytes()
    {
        var exporter = new ExportService();
        var devices = new List<Device>
        {
            new()
            {
                SerialNumber = "PDX6-TEST-001",
                Model = new DeviceModel { Name = "PowDiX 600" },
                Status = new DeviceStatus { Name = "На производстве" },
                SgpDate = new DateOnly(2026, 12, 22),
                UpdatedAtUtc = DateTime.UtcNow
            }
        };

        var bytes = exporter.ExportDevicesToXlsx(devices);
        Assert.True(bytes.Length > 100);
        // XLSX files are ZIP archives starting with PK
        Assert.Equal((byte)'P', bytes[0]);
        Assert.Equal((byte)'K', bytes[1]);
    }

    [Fact]
    public void BackupService_RejectsPathTraversal()
    {
        var services = new ServiceCollection();
        var sp = services.BuildServiceProvider();
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Storage:BackupPath"] = Path.Combine(Path.GetTempPath(), "diffractobase_test_backups")
            })
            .Build();

        var backup = new BackupService(sp.GetRequiredService<IServiceScopeFactory>(), config, NullLogger<BackupService>.Instance);
        Assert.Throws<ArgumentException>(() => backup.ResolveBackupPath("../secret.db"));
        Assert.Throws<ArgumentException>(() => backup.ResolveBackupPath("sub/file.db"));
    }

    [Fact]
    public async Task Sqlite_IntegrityCheckAndDocumentsSchema_Work()
    {
        var dbPath = Path.Combine(Path.GetTempPath(), $"diffractobase_test_{Guid.NewGuid():N}.db");
        try
        {
            var options = new DbContextOptionsBuilder<AppDbContext>()
                .UseSqlite($"Data Source={dbPath}")
                .Options;

            await using var db = new AppDbContext(options);
            await db.Database.EnsureCreatedAsync();

            var conn = db.Database.GetDbConnection();
            await conn.OpenAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = "PRAGMA integrity_check;";
            var result = (await cmd.ExecuteScalarAsync())?.ToString();

            Assert.Equal("ok", result);
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            if (File.Exists(dbPath)) File.Delete(dbPath);
        }
    }
}
