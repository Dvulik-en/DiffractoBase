namespace DiffractoBase.Api.Dtos;

public record LoginRequest(string Username, string Password);

public record RegisterRequest(
    string Username,
    string FullName,
    string? Email,
    string Password
);

public record ApproveUserRequest(string Role);

public record UserDto(
    int Id,
    string Username,
    string FullName,
    string? Email,
    string Role,
    bool IsActive,
    bool PendingApproval,
    DateTime? LockoutEndUtc,
    DateTime CreatedAtUtc,
    DateTime UpdatedAtUtc
);

public record AuthResponse(
    string AccessToken,
    DateTime ExpiresAtUtc,
    UserDto User
);

public record CreateUserRequest(
    string Username,
    string FullName,
    string? Email,
    string Role,
    string Password
);

public record UpdateUserRequest(
    string FullName,
    string? Email,
    string Role,
    bool IsActive
);

public record ResetPasswordRequest(string NewPassword);
