using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NodaTime;

namespace Happengo.Api.Comments;

public enum CommentPhase
{
    [JsonStringEnumMemberName("before")] Before,
    [JsonStringEnumMemberName("during")] During,
    [JsonStringEnumMemberName("after")] After
}

public static class CommentTiming
{
    public static CommentPhase At(Instant createdAt, Instant startAt, Instant endAt) =>
        createdAt < startAt ? CommentPhase.Before :
        createdAt < endAt ? CommentPhase.During : CommentPhase.After;
}

internal sealed class Comment
{
    public Guid Id { get; init; }
    public Guid EventId { get; init; }
    public Guid AuthorUserId { get; init; }
    public required string Body { get; init; }
    public Instant CreatedAt { get; init; }
    public Instant? HiddenAt { get; set; }
    public string? HideReason { get; set; }
    public string? HideSource { get; set; }
    public CommentPhase Phase { get; init; }
}

internal static class StoredCommentPhase
{
    public static string Write(CommentPhase phase) => phase.ToString().ToLowerInvariant();
    public static CommentPhase Read(string value) => Enum.Parse<CommentPhase>(value, ignoreCase: true);
}

internal sealed class CommentConfiguration : IEntityTypeConfiguration<Comment>
{
    public void Configure(EntityTypeBuilder<Comment> builder)
    {
        builder.ToTable("comments", table =>
        {
            table.HasCheckConstraint("ck_comments_hide_source", "(hidden_at IS NULL AND hide_source IS NULL) OR (hidden_at IS NOT NULL AND hide_source IS NOT NULL AND hide_source IN ('moderator', 'auto_reports'))");
            table.HasCheckConstraint("ck_comments_phase", "phase IN ('before', 'during', 'after')");
            table.HasCheckConstraint("ck_comments_body", "body = btrim(body) AND char_length(body) BETWEEN 1 AND 1000 AND body ~ '[^[:space:]]'");
        });
        builder.Property(row => row.HideSource).HasMaxLength(16);
        builder.Property(row => row.HideReason).HasMaxLength(500);
        builder.Property(row => row.Body).IsRequired().HasMaxLength(1000);
        builder.Property(row => row.Phase)
            .HasConversion(value => StoredCommentPhase.Write(value), value => StoredCommentPhase.Read(value))
            .HasMaxLength(16);
        builder.HasIndex(row => new { row.EventId, row.CreatedAt });
    }
}
