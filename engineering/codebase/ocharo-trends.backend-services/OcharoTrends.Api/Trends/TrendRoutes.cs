using OcharoTrends.Domain.Trends.Models;
using OcharoTrends.Api.Trends.Models;
using OcharoTrends.Api.Access;
using OcharoTrends.Application.Trends.Commands;
using OcharoTrends.Application.Trends.Queries;
using WoW.Two.Sdk.Beta.Be.Foundation.Errors;
using WoW.Two.Sdk.Beta.Be.Foundation.Validation;
using WoW.Two.Sdk.Beta.Be.Identity.Bff;
using WoW.Two.Sdk.Beta.Be.Mediator;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoTrends.Api.Trends;

internal static class TrendRoutes
{
    internal static void MapTrends(this WebApplication app, ReviewAccess access)
    {
        app.MapGet("/api/trends/public/guides", async (ISender sender, CancellationToken ct) =>
            Answer(await sender.SendAsync(new ListPublishedGuidesQuery(), ct))).AllowAnonymous();
        app.MapGet("/api/trends/public/storyboards/{guide}/{file}", async (
            string guide, string file, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new GetStoryboardImageQuery(guide, file), ct)).Match<IResult>(
                success => Results.File(success.Data.Path, success.Data.ContentType),
                failure => failure.Error is { Type: AppErrorType.NotFound }
                    ? Results.NotFound()
                    : throw failure.Error.ToException())).AllowAnonymous();

        var review = app.MapGroup("/api/trends/review");

        if (!access.Enabled)
        {
            app.MapGet("/api/identity/session", () => Results.Ok(new { data = new { isAuthenticated = false } }));
            app.MapGet("/api/identity/sign-in", ReviewUnavailable);
            review.MapGet("/videos", ReviewUnavailable);
            review.MapPut("/videos/{id}", ReviewUnavailable);

            return;
        }

        app.MapIdentityBffEndpoints();
        review.RequireAuthorization(ReviewAccess.MemberPolicy);

        review.MapGet("/videos", async (ISender sender, CancellationToken ct) =>
            Answer(await sender.SendAsync(new ListReviewVideosQuery(access.OrganizationId), ct)));
        review.MapPut("/videos/{id}", async (
            string id,
            PutVideoReviewRequest request,
            HttpContext context,
            ISender sender,
            CancellationToken cancellationToken) =>
        {
            var command = new PutVideoReviewCommand(
                access.OrganizationId,
                id,
                ReviewAccess.Subject(context.User)!,
                new Review(request.Status, request.Note));
            return Answer(await sender.SendAsync(command, cancellationToken));
        }).RequireAuthorization(ReviewAccess.EditorPolicy);
    }

    private static IResult Answer<T>(AppResult<T> result) where T : notnull
    {
        return result.Match<IResult>(
            success => Results.Ok(success.Data),
            failure => failure.Error switch
            {
                ValidationError validation => Results.ValidationProblem(validation.Failures
                    .GroupBy(field => field.Property)
                    .ToDictionary(fields => fields.Key, fields => fields.Select(field => field.Message).ToArray())),
                { Type: AppErrorType.NotFound } => Results.NotFound(),
                _ => throw failure.Error.ToException(),
            });
    }

    private static IResult ReviewUnavailable() => Results.Problem(
        statusCode: StatusCodes.Status503ServiceUnavailable, title: "Ocharo Trends review is unavailable",
        detail: "Configure Ocharo Identity, the organization and PostgreSQL before opening the review board.");
}
