using System.Security.Claims;
using System.Threading.RateLimiting;
using DiffractoBase.Api.Data;
using DiffractoBase.Api.Middleware;
using DiffractoBase.Api.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Serilog;
using Serilog.Formatting.Compact;

var builder = WebApplication.CreateBuilder(args);

// Ensure required data directories exist
var dataRoot = builder.Configuration["Storage:DataRoot"] ?? "/app/data";
var logPath = builder.Configuration["Storage:LogPath"] ?? Path.Combine(dataRoot, "logs");
var glbPath = builder.Configuration["Storage:GlbPath"] ?? Path.Combine(dataRoot, "assets", "glb");
var docsPath = builder.Configuration["Storage:DocumentsPath"] ?? Path.Combine(dataRoot, "documents");
var updatesPath = builder.Configuration["Storage:UpdatesPath"] ?? Path.Combine(dataRoot, "updates");
var backupPath = builder.Configuration["Storage:BackupPath"] ?? Path.Combine(dataRoot, "backups");
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
                       ?? $"Data Source={Path.Combine(dataRoot, "db", "diffractobase.db")}";

var dbProvider = (builder.Configuration["Database:Provider"] ?? "Sqlite").Trim();
var isPostgres = string.Equals(dbProvider, "Postgres", StringComparison.OrdinalIgnoreCase)
                 || string.Equals(dbProvider, "PostgreSQL", StringComparison.OrdinalIgnoreCase);

Directory.CreateDirectory(logPath);
Directory.CreateDirectory(glbPath);
Directory.CreateDirectory(docsPath);
Directory.CreateDirectory(updatesPath);
Directory.CreateDirectory(backupPath);
if (!isPostgres)
{
    var dbFilePart = connectionString.Replace("Data Source=", "", StringComparison.OrdinalIgnoreCase).Split(';')[0].Trim();
    var dbDir = Path.GetDirectoryName(Path.GetFullPath(dbFilePart));
    if (!string.IsNullOrEmpty(dbDir)) Directory.CreateDirectory(dbDir);
}

// Serilog structured JSON to stdout + rolling file
Log.Logger = new LoggerConfiguration()
    .ReadFrom.Configuration(builder.Configuration)
    .Enrich.FromLogContext()
    .Enrich.WithProperty("Service", "DiffractoBase.Api")
    .WriteTo.Console(new RenderedCompactJsonFormatter())
    .WriteTo.File(
        new CompactJsonFormatter(),
        Path.Combine(logPath, "diffractobase-.json"),
        rollingInterval: RollingInterval.Day,
        retainedFileCountLimit: 30,
        fileSizeLimitBytes: 25 * 1024 * 1024,
        rollOnFileSizeLimit: true)
    .CreateLogger();

builder.Host.UseSerilog();

// Services
builder.Services.AddHttpContextAccessor();
builder.Services.AddDbContext<AppDbContext>(options =>
{
    if (isPostgres)
        options.UseNpgsql(connectionString);
    else
        options.UseSqlite(connectionString);
});

builder.Services.AddSingleton<JwtTokenService>();
builder.Services.AddScoped<AuditService>();
builder.Services.AddScoped<ExportService>();
builder.Services.AddScoped<AssetService>();
builder.Services.AddSingleton<BackupService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<BackupService>());

// JWT Auth with TokenVersion verification
var jwtService = new JwtTokenService(builder.Configuration);
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.MapInboundClaims = true;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwtService.Issuer,
            ValidateAudience = true,
            ValidAudience = jwtService.Audience,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = jwtService.GetSigningKey(),
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromSeconds(30)
        };
        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = async context =>
            {
                var userIdStr = context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
                var tvStr = context.Principal?.FindFirstValue("tv");
                if (!int.TryParse(userIdStr, out var userId) || !int.TryParse(tvStr, out var tv))
                {
                    context.Fail("Invalid token claims.");
                    return;
                }

                var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
                var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId);
                if (user == null || !user.IsActive || user.TokenVersion != tv)
                {
                    context.Fail("Session has been revoked.");
                }
            }
        };
    });

builder.Services.AddAuthorization();

// Rate limiting for /api/auth/login
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("login", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0
            }));
});

builder.Services.AddCors(options =>
{
    options.AddPolicy("DevCors", policy =>
    {
        policy.WithOrigins("http://localhost:5173", "http://127.0.0.1:5173")
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials()
            .WithExposedHeaders(RequestIdMiddleware.HeaderName);
    });
});

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var app = builder.Build();

// Apply migrations (or create schema if no migrations exist yet) & seed
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    var logger = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();

    var pending = await db.Database.GetPendingMigrationsAsync();
    if (pending.Any())
    {
        logger.LogInformation("Applying {Count} pending EF Core migrations...", pending.Count());
        await db.Database.MigrateAsync();
    }
    else
    {
        await db.Database.EnsureCreatedAsync();
    }

    // Safe idempotent schema upgrade for existing SQLite databases (no data loss)
    if (!isPostgres)
    {
        await EnsureSqliteColumnsAsync(db, logger);
    }

    await DbSeeder.SeedAsync(db, app.Configuration, logger);

    // Clear stale pending update marker if watcher already consumed pending.json
    var pendingJson = Path.Combine(updatesPath, "pending.json");
    if (!File.Exists(pendingJson))
    {
        var upd = await db.UpdateSettings.FirstOrDefaultAsync(x => x.Id == 1);
        if (upd?.ScheduledApplyAtUtc != null)
        {
            upd.PendingVersion = null;
            upd.PendingFileName = null;
            upd.ScheduledApplyAtUtc = null;
            upd.CurrentVersion = DiffractoBase.Api.Controllers.SystemUpdateController.CurrentAppVersion;
            upd.LastStatus = $"Обновление применено. Текущая версия: v{upd.CurrentVersion}.";
            upd.UpdatedAtUtc = DateTime.UtcNow;
            await db.SaveChangesAsync();
        }
    }
}

app.UseMiddleware<RequestIdMiddleware>();
app.UseMiddleware<ExceptionHandlingMiddleware>();

app.UseSerilogRequestLogging(options =>
{
    options.EnrichDiagnosticContext = (diagnosticContext, httpContext) =>
    {
        diagnosticContext.Set("RequestId", httpContext.TraceIdentifier);
        var userId = httpContext.User?.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!string.IsNullOrEmpty(userId))
            diagnosticContext.Set("UserId", userId);
    };
});

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
    app.UseCors("DevCors");
}

app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

try
{
    Log.Information("Starting DiffractoBase API");
    await app.RunAsync();
}
catch (Exception ex)
{
    Log.Fatal(ex, "DiffractoBase API terminated unexpectedly");
}
finally
{
    Log.CloseAndFlush();
}

static async Task EnsureSqliteColumnsAsync(AppDbContext db, Microsoft.Extensions.Logging.ILogger logger)
{
    var conn = db.Database.GetDbConnection();
    if (conn.State != System.Data.ConnectionState.Open)
        await conn.OpenAsync();

    async Task EnsureTableAsync(string createSql)
    {
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = createSql;
        await cmd.ExecuteNonQueryAsync();
    }

    async Task EnsureColumnAsync(string table, string column, string sqlType)
    {
        var exists = false;
        await using (var pragma = conn.CreateCommand())
        {
            pragma.CommandText = $"PRAGMA table_info(\"{table}\");";
            await using var reader = await pragma.ExecuteReaderAsync();
            while (await reader.ReadAsync())
            {
                if (string.Equals(reader.GetString(1), column, StringComparison.OrdinalIgnoreCase))
                {
                    exists = true;
                    break;
                }
            }
        }

        if (!exists)
        {
            logger.LogInformation("Adding missing SQLite column {Table}.{Column}", table, column);
            await using var alter = conn.CreateCommand();
            alter.CommandText = $"ALTER TABLE \"{table}\" ADD COLUMN \"{column}\" {sqlType};";
            await alter.ExecuteNonQueryAsync();
        }
    }

    await EnsureTableAsync("""
        CREATE TABLE IF NOT EXISTS "UpdateSettings" (
            "Id" INTEGER NOT NULL PRIMARY KEY,
            "AutoCheckEnabled" INTEGER NOT NULL DEFAULT 1,
            "AutoApplyOnPush" INTEGER NOT NULL DEFAULT 0,
            "RepoBranch" TEXT NOT NULL DEFAULT 'main',
            "CheckIntervalHours" INTEGER NOT NULL DEFAULT 6,
            "WebhookUrl" TEXT NULL,
            "CurrentVersion" TEXT NOT NULL DEFAULT '1.2.0',
            "LastCheckedAtUtc" TEXT NULL,
            "LastStatus" TEXT NOT NULL DEFAULT 'Ожидание проверки',
            "PendingVersion" TEXT NULL,
            "PendingFileName" TEXT NULL,
            "ScheduledApplyAtUtc" TEXT NULL,
            "UpdatedAtUtc" TEXT NOT NULL
        );
        """);

    await EnsureColumnAsync("UpdateSettings", "RepoUrl", "TEXT NOT NULL DEFAULT 'https://github.com/Dvulik-en/DiffractoBase'");
    await EnsureColumnAsync("UpdateSettings", "PendingVersion", "TEXT NULL");
    await EnsureColumnAsync("UpdateSettings", "PendingFileName", "TEXT NULL");
    await EnsureColumnAsync("UpdateSettings", "ScheduledApplyAtUtc", "TEXT NULL");
    await EnsureColumnAsync("Devices", "ExtraEquipment", "TEXT NULL");
    await EnsureColumnAsync("Users", "PendingApproval", "INTEGER NOT NULL DEFAULT 0");
}
