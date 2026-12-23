using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Web.ExceptionHandling.Factories;

namespace OcharoEvents.Api.Access.Extensions;

/// <summary>Answers a request from middleware with the SDK problem details of an application error.</summary>
public static class ProblemHttpContextExtensions
{
    /// <summary>Writes an application error as the problem a controller's failure arm answers.</summary>
    /// <param name="http">The request to answer.</param>
    /// <param name="error">The error to write.</param>
    public static Task WriteProblemAsync(this HttpContext http, AppError error)
    {
        var services = http.RequestServices;
        var problem = services.GetRequiredService<IAppErrorProblemDetailsFactory>().Create(error, http);
        return services.GetRequiredService<IProblemDetailsService>()
            .WriteAsync(new ProblemDetailsContext { HttpContext = http, ProblemDetails = problem }).AsTask();
    }
}
