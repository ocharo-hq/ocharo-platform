namespace BrandWorkspace.Domain.Sourcing.Enums;

/// <summary>Refers to the ways a contact route reaches a supplier.</summary>
public enum ContactChannelType
{
    /// <summary>Refers to a WhatsApp number.</summary>
    Whatsapp,

    /// <summary>Refers to an email address.</summary>
    Email,

    /// <summary>Refers to a phone number.</summary>
    Phone,

    /// <summary>Refers to a web contact form.</summary>
    Form,

    /// <summary>Refers to a website.</summary>
    Website,

    /// <summary>Refers to an Instagram account.</summary>
    Instagram,

    /// <summary>Refers to a Facebook account.</summary>
    Facebook,

    /// <summary>Refers to a Telegram account.</summary>
    Telegram,

    /// <summary>Refers to a marketplace listing.</summary>
    Marketplace,

    /// <summary>Refers to any other route.</summary>
    Other,
}
