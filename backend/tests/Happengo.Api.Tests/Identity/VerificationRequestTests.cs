using System.Net;
using Happengo.Api.Identity.Profile;
using Happengo.Api.Identity.VerificationRequests;
using Happengo.Api.Moderation;
using Happengo.Api.Tests.Support;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Tests.Identity;

public sealed class VerificationRequestTests(ApiFactory factory) : IntegrationTest
{
    private const string SubmitPath = "/v1/me/verification-requests";
    private const string LatestPath = SubmitPath + "/latest";
    private const string ReviewPath = "/v1/moderation/verification-requests";
    private const string Proof = "https://example.org/proof";
    private static readonly SubmitVerificationRequest Valid = new("business", " Restaurant ", Proof, "Proof of ownership");

    [Fact]
    public async Task One_pending_request_hides_proof_from_requesters_and_can_be_approved_by_another_moderator()
    {
        await factory.ResetAsync();
        using var host = factory.WithWebHostBuilder(builder => builder
            .UseSetting("Moderation:ModeratorUserIds:0", "moderator").UseSetting("Moderation:ModeratorUserIds:1", "requester"));
        using var client = host.CreateClient();
        using var empty = await client.SendAsync(ApiJson.Get(LatestPath, "requester"));
        Assert.Equal(HttpStatusCode.NoContent, empty.StatusCode);
        using var anonymous = await client.SendAsync(ApiJson.Post(SubmitPath, Valid));
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);

        using var created = await client.SendAsync(ApiJson.Post(SubmitPath, Valid, "requester"));
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var submitted = (await created.Content.Read<RequesterVerificationResponse>())!;
        Assert.Equal("Restaurant", submitted.Label);
        Assert.DoesNotContain(Proof, await created.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        using var duplicate = await client.SendAsync(ApiJson.Post(SubmitPath, Valid, "requester"));
        await AssertProblem(duplicate, HttpStatusCode.Conflict, "already_pending");

        using var denied = await client.SendAsync(ApiJson.Get(ReviewPath, "reader"));
        Assert.Equal(HttpStatusCode.NotFound, denied.StatusCode);
        using var queue = await client.SendAsync(ApiJson.Get(ReviewPath, "moderator"));
        var entry = Assert.Single((await queue.Content.Read<ModeratorVerificationResponse[]>())!);
        Assert.Equal(Proof, entry.ProofUrl);
        using var summary = await client.SendAsync(ApiJson.Get("/v1/moderation/summary", "moderator"));
        Assert.Equal(1, (await summary.Content.Read<ModerationSummaryResponse>())!.PendingVerificationRequests);

        foreach (var action in new[] { "approve", "reject" })
        {
            using var self = await client.SendAsync(ApiJson.Post($"{ReviewPath}/{submitted.Id}/{action}", new { reason = "Self" }, "requester"));
            await AssertProblem(self, HttpStatusCode.Conflict, "moderation_conflict");
            using var blocked = await client.SendAsync(ApiJson.Post($"{ReviewPath}/{submitted.Id}/{action}", new { reason = "Reader" }, "reader"));
            Assert.Equal(HttpStatusCode.NotFound, blocked.StatusCode);
        }

        using var approved = await client.SendAsync(ApiJson.Post($"{ReviewPath}/{submitted.Id}/approve",
            new ApproveVerificationRequest("Reviewed evidence", "organization", "Community"), "moderator"));
        Assert.Equal(HttpStatusCode.NoContent, approved.StatusCode);
        using var latest = await client.SendAsync(ApiJson.Get(LatestPath, "requester"));
        var result = (await latest.Content.Read<RequesterVerificationResponse>())!;
        Assert.Equal("approved", result.Status);
        Assert.Null(result.DecisionReason);
        Assert.DoesNotContain(Proof, await latest.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        using var profile = await client.SendAsync(ApiJson.Get($"/v1/users/{entry.UserId}"));
        Assert.Equal(new VerificationBadge("organization", "Community"), (await profile.Content.Read<PublicProfileResponse>())!.Verification);
        Assert.DoesNotContain(Proof, await profile.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        using var me = await client.SendAsync(ApiJson.Get("/v1/me", "requester"));
        Assert.DoesNotContain(Proof, await me.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        using var verified = await client.SendAsync(ApiJson.Post(SubmitPath, Valid, "requester"));
        await AssertProblem(verified, HttpStatusCode.Conflict, "already_verified");
        var audit = await factory.WithDb(db => db.ModerationActions.SingleAsync(row => row.TargetId == entry.UserId));
        Assert.Equal("approve_verification_request", audit.Action);
        Assert.Contains(submitted.Id.ToString(), audit.Reason, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Rejection_exposes_only_its_reason_and_allows_resubmission_after_48_hours()
    {
        await factory.ResetAsync();
        using var host = factory.WithWebHostBuilder(builder => builder.UseSetting("Moderation:ModeratorUserIds:0", "moderator"));
        using var client = host.CreateClient();
        using var created = await client.SendAsync(ApiJson.Post(SubmitPath, Valid, "requester"));
        var request = (await created.Content.Read<RequesterVerificationResponse>())!;
        using var rejected = await client.SendAsync(ApiJson.Post($"{ReviewPath}/{request.Id}/reject", new { reason = "Please provide a business site" }, "moderator"));
        Assert.Equal(HttpStatusCode.NoContent, rejected.StatusCode);
        using var latest = await client.SendAsync(ApiJson.Get(LatestPath, "requester"));
        var row = (await latest.Content.Read<RequesterVerificationResponse>())!;
        Assert.Equal("rejected", row.Status);
        Assert.Equal("Please provide a business site", row.DecisionReason);
        Assert.DoesNotContain(Proof, await latest.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        Assert.Equal("reject_verification_request", await factory.WithDb(db => db.ModerationActions.Select(a => a.Action).SingleAsync()));
        factory.Clock.Set(TestData.Now + Duration.FromHours(47));
        using var held = await client.SendAsync(ApiJson.Post(SubmitPath, Valid, "requester"));
        await AssertProblem(held, HttpStatusCode.Conflict, "cooldown");
        Assert.Contains("retryAt", await held.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        factory.Clock.Set(TestData.Now + Duration.FromHours(48));
        using var resubmit = await client.SendAsync(ApiJson.Post(SubmitPath, Valid, "requester"));
        Assert.Equal(HttpStatusCode.Created, resubmit.StatusCode);
    }

    [Fact]
    public async Task Direct_verification_closes_pending_requests_but_cannot_verify_a_suspended_subject()
    {
        await factory.ResetAsync();
        using var host = factory.WithWebHostBuilder(builder => builder.UseSetting("Moderation:ModeratorUserIds:0", "moderator"));
        using var client = host.CreateClient();
        using var profile = await client.SendAsync(ApiJson.Get("/v1/me", "requester"));
        var id = (await profile.Content.Read<ProfileResponse>())!.Id;
        using var created = await client.SendAsync(ApiJson.Post(SubmitPath, Valid, "requester"));
        var request = (await created.Content.Read<RequesterVerificationResponse>())!;
        await factory.WithDb(db => db.Users.Where(row => row.Id == id)
            .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.SuspendedAt, TestData.Now)));
        using var forbidden = await client.SendAsync(ApiJson.Post(SubmitPath, Valid, "requester"));
        await AssertProblem(forbidden, HttpStatusCode.Forbidden, "account_suspended");
        using var readable = await client.SendAsync(ApiJson.Get(LatestPath, "requester"));
        Assert.Equal(HttpStatusCode.OK, readable.StatusCode);
        using var conflict = await client.SendAsync(ApiJson.Post($"{ReviewPath}/{request.Id}/approve", new { reason = "Review" }, "moderator"));
        await AssertProblem(conflict, HttpStatusCode.Conflict, "moderation_conflict");
        await factory.WithDb(db => db.Users.Where(row => row.Id == id)
            .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.SuspendedAt, (Instant?)null)));
        using var direct = await client.SendAsync(ApiJson.Post($"/v1/moderation/users/{id}/verify",
            new VerifyProfileRequest("business", "Restaurant", "Direct proof"), "moderator"));
        Assert.Equal(HttpStatusCode.OK, direct.StatusCode);
        using var latest = await client.SendAsync(ApiJson.Get(LatestPath, "requester"));
        Assert.Equal("approved", (await latest.Content.Read<RequesterVerificationResponse>())!.Status);
        Assert.Equal("verify_user", await factory.WithDb(db => db.ModerationActions.Select(a => a.Action).SingleAsync()));
    }

    [Fact]
    public async Task Invalid_input_is_rejected_and_three_recent_rows_trigger_the_domain_cap()
    {
        await factory.ResetAsync();
        using var client = factory.CreateClient();
        foreach (var input in new[] { Valid with { Type = "other" }, Valid with { Label = "example.org" },
            Valid with { ProofUrl = "https://127.0.0.1" }, Valid with { Message = "bad\tmessage" }, Valid with { Message = new string('x', 501) } })
        {
            using var invalid = await client.SendAsync(ApiJson.Post(SubmitPath, input, "requester"));
            Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        }

        using var me = await client.SendAsync(ApiJson.Get("/v1/me", "requester"));
        var id = (await me.Content.Read<ProfileResponse>())!.Id;
        // Seed decided history without a current badge so the cap can be exercised independently.
        await factory.WithDb(async db =>
        {
            for (var index = 1; index <= 3; index++)
            {
                var at = TestData.Now - Duration.FromHours(index);
                var row = new VerificationRequest
                {
                    Id = Guid.NewGuid(),
                    UserId = id,
                    Type = "person",
                    RequestedLabel = "Person",
                    ProofUrl = Proof,
                    Message = "Old request",
                    CreatedAt = at,
                    UpdatedAt = at,
                };
                row.Decide("approved", id, "Historical approval", at);
                db.Add(row);
            }
            await db.SaveChangesAsync();
        });
        using var capped = await client.SendAsync(ApiJson.Post(SubmitPath, Valid, "requester"));
        await AssertProblem(capped, HttpStatusCode.TooManyRequests, "verification_request_rate_limited");
        Assert.NotNull(capped.Headers.RetryAfter);
    }

    private static async Task AssertProblem(HttpResponseMessage response, HttpStatusCode status, string code)
    {
        Assert.Equal(status, response.StatusCode);
        Assert.Contains(code, await response.Content.ReadAsStringAsync(), StringComparison.Ordinal);
    }
}
