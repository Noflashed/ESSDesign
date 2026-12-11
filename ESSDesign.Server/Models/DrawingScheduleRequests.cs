using System.ComponentModel.DataAnnotations;

namespace ESSDesign.Server.Models;

public sealed record SaveScheduledDrawingRequest(
    Guid Id,
    [Required] string ProjectId,
    [Required, StringLength(500)] string Design,
    DateOnly DateRequired,
    [Required] string Status,
    [Required, StringLength(32)] string Revision,
    [StringLength(200)] string? RevisionSourceId);

public sealed record SetScheduledDrawingStatusRequest(
    [Required, MinLength(1), MaxLength(100)] Guid[] Ids,
    [Required] string Status);
