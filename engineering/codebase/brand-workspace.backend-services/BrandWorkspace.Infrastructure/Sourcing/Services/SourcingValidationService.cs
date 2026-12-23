using BrandWorkspace.Application.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using System.Text.RegularExpressions;
using BrandWorkspace.Application.Preparation.Models;
using BrandWorkspace.Application.Sourcing.Models;
using BrandWorkspace.Domain.Sourcing.Constants;
using BrandWorkspace.Domain.Sourcing.Enums;
using WoD.Sdk.Beta.Be.Foundation.Naming;

namespace BrandWorkspace.Infrastructure.Sourcing.Services;

/// <summary>Normalizes and bounds sourcing fields before they reach organization-scoped persistence.</summary>
public sealed partial class SourcingValidationService
{
    public SupplierInput Supplier(
        string? name,
        string? stage,
        string? country,
        string? city,
        string? website,
        string? notes)
    {
        return new SupplierInput(
            Required(name, "Supplier name", SourcingConstants.SupplierNameMaxLength),
            stage is null ? SupplierStageType.Lead : Stage(stage),
            Country(country),
            Optional(city, "City", SourcingConstants.CityMaxLength),
            Url(website, "Website"),
            Text(notes, "Notes", SourcingConstants.SupplierNotesMaxLength));
    }

    public PersonInput Person(string? name, string? role, string? notes)
    {
        return new PersonInput(
            Required(name, "Person name", SourcingConstants.PersonNameMaxLength),
            Optional(role, "Role", SourcingConstants.RoleMaxLength),
            Text(notes, "Notes", SourcingConstants.NotesMaxLength));
    }

    public RouteInput Route(
        string? channel,
        string? destination,
        string? label,
        string? sourceUrl,
        bool verified,
        bool isPrimary,
        Guid? personId,
        string? notes)
    {
        ContactChannelType validatedChannel = Channel(channel);
        return new RouteInput(
            validatedChannel,
            Destination(validatedChannel, destination),
            Optional(label, "Label", SourcingConstants.RouteLabelMaxLength),
            Url(sourceUrl, "Source link"),
            verified,
            isPrimary,
            personId,
            Text(notes, "Notes", SourcingConstants.NotesMaxLength));
    }

    public MediaUpdateInput Media(Guid? supplierId, string? capture, string? caption)
    {
        return new MediaUpdateInput(supplierId, Capture(capture), Caption(caption));
    }

    public SupplierStageType Stage(string? value) => Member<SupplierStageType>(value?.Trim())
        ?? throw Invalid("Choose a supplier stage: " + Labels<SupplierStageType>() + ".");

    public SupplierStageType? StageFilter(string? value) => string.IsNullOrWhiteSpace(value) ? null : Stage(value);

    public ContactChannelType Channel(string? value) => Member<ContactChannelType>(value?.Trim())
        ?? throw Invalid("Choose a contact channel: " + Labels<ContactChannelType>() + ".");

    public MediaCaptureType Capture(string? value)
    {
        return string.IsNullOrWhiteSpace(value)
            ? MediaCaptureType.Original
            : Member<MediaCaptureType>(value.Trim())
                ?? throw Invalid("Capture must be original, screenshot or derived.");
    }

    public string Caption(string? value) => Text(value, "Caption", SourcingMediaConstants.CaptionMaxLength);

    public string? Query(string? value) => Optional(value, "Search", SourcingConstants.SearchMaxLength);

    public string? Key(string? value)
    {
        if (value is null) return null;
        return KeyPattern().IsMatch(value) ? value
            : throw Invalid("Import keys use 1–64 lowercase letters, digits and hyphens.");
    }

    public string? SourceLabel(string? value) =>
        Optional(value, "Source label", SourcingMediaConstants.SourceLabelMaxLength);

    public string? SourceMessageId(string? value) =>
        Optional(value, "Source message", SourcingMediaConstants.SourceMessageMaxLength);

    /// <summary>
    /// Keeps only the final file name segment and replaces characters that are unsafe in headers or paths.
    /// </summary>
    public string OriginalName(string? value)
    {
        string name = (value ?? "").Replace('\\', '/');
        name = name[(name.LastIndexOf('/') + 1)..].Trim();
        name = new string(name
            .Select(character => char.IsControl(character) || character is ':' or '"' ? '_' : character)
            .ToArray());
        if (name is "" or "." or "..") name = "upload";
        const int maximum = SourcingMediaConstants.OriginalNameMaxLength;
        if (name.Length <= maximum) return name;
        // Cutting between the two halves of a pair leaves text PostgreSQL's encoder refuses.
        return name[..(char.IsHighSurrogate(name[maximum - 1]) ? maximum - 1 : maximum)];
    }

    public void Page(int limit, int offset)
    {
        if (limit is < 1 or > SourcingConstants.PageMaxLimit || offset is < 0 or > SourcingConstants.PageMaxOffset)
            throw Invalid("Limit must be 1 to 200 and offset must be 0 to 1000000.");
    }

    public void Revision(int revision)
    {
        if (revision is < 1 or int.MaxValue) throw Invalid("Provide a valid expected revision.");
    }

    public IReadOnlyList<Guid> MediaIds(IReadOnlyList<Guid>? ids)
    {
        if (ids is null || ids.Count is < 1 or > SourcingMediaConstants.MaximumAssignedMedia)
            throw Invalid($"Select 1 to {SourcingMediaConstants.MaximumAssignedMedia} media items.");
        return ids.Distinct().ToArray();
    }

    private string Destination(ContactChannelType channel, string? value)
    {
        string destination = Required(value, "Destination", SourcingConstants.DestinationMaxLength);
        switch (channel)
        {
            case ContactChannelType.Whatsapp or ContactChannelType.Phone:
                string number = PhoneSeparators().Replace(destination, "");
                return PhonePattern().IsMatch(number) ? number
                    : throw Invalid("Phone and WhatsApp destinations need 6 to 20 digits, optionally starting with +.");
            case ContactChannelType.Email:
                string email = destination.ToLowerInvariant();
                return email.Length <= SourcingConstants.EmailMaxLength && EmailPattern().IsMatch(email)
                    ? email
                    : throw Invalid("Enter a valid email address.");
            case ContactChannelType.Website or ContactChannelType.Form or ContactChannelType.Marketplace:
                return Url(destination, "Destination")!;
            default:
                return destination;
        }
    }

    private static string? Country(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        string country = value.Trim().ToUpperInvariant();
        return CountryPattern().IsMatch(country)
            ? country
            : throw Invalid("Use a two-letter country code such as IN or UZ.");
    }

    private static string? Url(string? value, string field)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        string url = value.Trim();
        if (url.Length > SourcingConstants.UrlMaxLength || url.Any(char.IsControl)
            || !Uri.TryCreate(url, UriKind.Absolute, out Uri? uri)
            || uri.Scheme is not ("http" or "https") || string.IsNullOrEmpty(uri.Host))
            throw Invalid($"{field} must be an http or https address.");
        return url;
    }

    /// <summary>Gets the member a wire label names, spelled exactly; none otherwise.</summary>
    private static TEnum? Member<TEnum>(string? label)
        where TEnum : struct, Enum
    {
        return EnumNameMapper<TEnum>.TryParse(label, CaseStyle.Snake, out var value)
            && EnumNameMapper<TEnum>.ToLabel(value, CaseStyle.Snake) == label
                ? value
                : null;
    }

    private static string Labels<TEnum>()
        where TEnum : struct, Enum
    {
        return string.Join(", ", Enum.GetValues<TEnum>()
            .Select(value => EnumNameMapper<TEnum>.ToLabel(value, CaseStyle.Snake)));
    }

    private static string Required(string? value, string field, int maximum)
    {
        return Optional(value, field, maximum) ?? throw Invalid($"{field} is required.");
    }

    private static string? Optional(string? value, string field, int maximum)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        string text = value.Trim();
        if (text.Length > maximum) throw Invalid($"{field} must be at most {maximum} characters.");
        if (text.Any(char.IsControl)) throw Invalid($"{field} must be a single line of text.");
        return text;
    }

    private static string Text(string? value, string field, int maximum)
    {
        string text = (value ?? "").Trim();
        if (text.Length > maximum) throw Invalid($"{field} must be at most {maximum} characters.");
        if (text.Any(character => char.IsControl(character) && character is not ('\n' or '\r' or '\t')))
            throw Invalid($"{field} contains unsupported control characters.");
        return text;
    }

    private static AppException Invalid(string message) => DeskErrors.Invalid(message).ToException();

    [GeneratedRegex(@"^[a-z0-9][a-z0-9-]{0,63}\z")]
    private static partial Regex KeyPattern();

    [GeneratedRegex(@"^[A-Z]{2}\z")]
    private static partial Regex CountryPattern();

    [GeneratedRegex(@"[\s\-().]")]
    private static partial Regex PhoneSeparators();

    [GeneratedRegex(@"^\+?[0-9]{6,20}\z")]
    private static partial Regex PhonePattern();

    [GeneratedRegex(@"^[^@\s]+@[^@\s]+\.[^@\s]+\z")]
    private static partial Regex EmailPattern();
}
