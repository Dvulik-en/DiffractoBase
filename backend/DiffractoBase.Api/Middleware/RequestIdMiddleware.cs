using Serilog.Context;

namespace DiffractoBase.Api.Middleware;

public class RequestIdMiddleware(RequestDelegate next)
{
    public const string HeaderName = "X-Request-Id";

    public async Task InvokeAsync(HttpContext context)
    {
        var requestId = context.Request.Headers[HeaderName].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(requestId))
        {
            requestId = context.TraceIdentifier;
        }
        else
        {
            // Keep safe length/characters only
            requestId = requestId.Length > 64 ? requestId[..64] : requestId;
            context.TraceIdentifier = requestId;
        }

        context.Response.Headers[HeaderName] = requestId;

        using (LogContext.PushProperty("RequestId", requestId))
        {
            await next(context);
        }
    }
}
