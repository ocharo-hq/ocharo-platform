using OcharoTrends.Domain.Trends.Models;
using FluentValidation;

namespace OcharoTrends.Infrastructure.Trends.Validators;

internal sealed class ReviewValidator : AbstractValidator<Review>
{
    public ReviewValidator()
    {
        RuleFor(review => review)
            .Must(review => review.IsValid())
            .OverridePropertyName("review")
            .WithMessage("Choose unreviewed, useful or skipped and add a note of at most 4000 characters.");
    }
}
