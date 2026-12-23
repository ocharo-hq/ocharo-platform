using System.Text.Json;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Designs.Models;
using OcharoCatalogue.Domain.Catalogue.Entities;

namespace OcharoCatalogue.Infrastructure.Catalogue.Designs.Mappers;

/// <summary>Maps stored designs to the view the designer reads.</summary>
public static class DesignProjections
{
    /// <summary>Maps a stored design to its detail.</summary>
    /// <param name="record">The design row.</param>
    public static CatalogueDesignDetail ToDetail(CatalogueDesignRecord record)
    {
        return new CatalogueDesignDetail(
            record.Id,
            record.Title,
            record.Revision,
            record.Archived,
            record.CreatedAtUtc,
            record.UpdatedAtUtc,
            CatalogueJson.Read<JsonElement>(record.Json));
    }
}
