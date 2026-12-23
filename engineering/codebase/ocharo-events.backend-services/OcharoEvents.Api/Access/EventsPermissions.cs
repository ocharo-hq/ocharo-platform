namespace OcharoEvents.Api.Access;

/// <summary>Holds the organization permissions of client 11's <c>events</c> namespace that this host checks.</summary>
public static class EventsPermissions
{
    /// <summary>Reads the organization's events: every route needs it, or the organization answers 404.</summary>
    public const string Read = "events:read";

    /// <summary>Proposes events and saves tracking; WoD Events checks it again on the exchanged token.</summary>
    public const string Track = "events:track";

    /// <summary>Sets the organization's Telegram delivery; WoD Events checks it again.</summary>
    public const string Admin = "events:admin";
}
