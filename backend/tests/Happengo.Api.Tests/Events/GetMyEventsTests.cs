using System.Net;
using Happengo.Api.Attendance;
using Happengo.Api.Events;
using Happengo.Api.Infrastructure;
using Happengo.Api.Events.CreateEvent;
using Happengo.Api.Tests.Support;
using Microsoft.EntityFrameworkCore;
using NodaTime;

namespace Happengo.Api.Tests.Events;

public sealed class GetMyEventsTests(ApiFactory factory) : IntegrationTest
{
    [Fact]
    public async Task Mine_returns_only_the_callers_owned_attending_and_requested_events()
    {
        await factory.ResetAsync();
        var client = factory.CreateClient();

        var anonymous = await client.SendAsync(ApiJson.Get("/v1/events/mine"));
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        var anonymousProblem = await anonymous.Content.Read<Microsoft.AspNetCore.Mvc.ProblemDetails>();
        Assert.Equal(ProblemTypes.Unauthorized, anonymousProblem!.Type);

        var owned = await CreateAsync("caller", "Owned dinner", ApprovalMode.Open);
        var attending = await CreateAsync("host", "Open gathering", ApprovalMode.Open);
        var requested = await CreateAsync("host-approval", "Approval gathering", ApprovalMode.Approval);
        var stranger = await CreateAsync("someone-else", "Not mine", ApprovalMode.Open);
        var rejected = await CreateAsync("reject-host", "Rejected gathering", ApprovalMode.Approval);

        var joined = await client.SendAsync(ApiJson.Post(
            $"/v1/events/{attending}/attendance", new JoinEventRequest(null), "caller"));
        Assert.Equal(HttpStatusCode.OK, joined.StatusCode);

        var asked = await client.SendAsync(ApiJson.Post(
            $"/v1/events/{requested}/attendance", new JoinEventRequest(null), "caller"));
        Assert.Equal(HttpStatusCode.OK, asked.StatusCode);

        var rejectedJoin = await client.SendAsync(ApiJson.Post(
            $"/v1/events/{rejected}/attendance", new JoinEventRequest(null), "caller"));
        Assert.Equal(HttpStatusCode.OK, rejectedJoin.StatusCode);
        var callerId = await factory.WithDb(db => db.Users
            .Where(user => user.Subject == "caller")
            .Select(user => user.Id)
            .SingleAsync());
        var decline = await client.SendAsync(ApiJson.Post(
            $"/v1/events/{rejected}/attendance/requests/{callerId}/reject", new { }, "reject-host"));
        Assert.Equal(HttpStatusCode.OK, decline.StatusCode);

        var response = await client.SendAsync(ApiJson.Get("/v1/events/mine", "caller"));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var page = await response.Content.Read<EventMapResponse>();
        var ids = page!.Items.Select(item => item.Id).ToHashSet();
        Assert.Contains(owned, ids);
        Assert.Contains(attending, ids);
        Assert.Contains(requested, ids);
        Assert.DoesNotContain(stranger, ids);
        Assert.DoesNotContain(rejected, ids);
        Assert.All(page.Items, item => Assert.Null(item.ShareToken));

        var hostPage = await client.SendAsync(ApiJson.Get("/v1/events/mine", "host"));
        var hostIds = (await hostPage.Content.Read<EventMapResponse>())!.Items.Select(item => item.Id);
        Assert.Equal([attending], hostIds);
        Assert.DoesNotContain(owned, hostIds);
    }

    [Fact]
    public async Task Mine_keeps_owned_and_attending_events_after_they_end_and_drops_a_request()
    {
        await factory.ResetAsync();
        var client = factory.CreateClient();
        var owned = await CreateAsync("owner", "Past owned", ApprovalMode.Open);
        var requested = await CreateAsync("other", "Past request", ApprovalMode.Approval);
        var asked = await client.SendAsync(ApiJson.Post(
            $"/v1/events/{requested}/attendance", new JoinEventRequest(null), "owner"));
        Assert.Equal(HttpStatusCode.OK, asked.StatusCode);

        factory.Clock.Set(TestData.Now + Duration.FromHours(3));
        var response = await client.SendAsync(ApiJson.Get("/v1/events/mine", "owner"));
        var page = await response.Content.Read<EventMapResponse>();
        var ids = page!.Items.Select(item => item.Id).ToArray();
        Assert.Contains(owned, ids);
        Assert.DoesNotContain(requested, ids);
        var ownedRow = Assert.Single(page.Items, item => item.Id == owned);
        Assert.False(ownedRow.HappeningNow);

        var map = await client.SendAsync(ApiJson.Get($"/v1/events?bbox={TestData.Bbox}"));
        var mapPage = await map.Content.Read<EventMapResponse>();
        Assert.DoesNotContain(mapPage!.Items, item => item.Id == owned);
    }

    [Fact]
    public async Task Hosted_and_participated_scopes_keep_their_own_events_and_past_attendance()
    {
        await factory.ResetAsync();
        using var client = factory.CreateClient();
        var owned = await CreateAsync("caller", "Hosted", ApprovalMode.Open);
        var attended = await CreateAsync("host", "Attended", ApprovalMode.Open);
        var requested = await CreateAsync("approval", "Requested", ApprovalMode.Approval);
        foreach (var id in new[] { attended, requested })
        {
            using var joined = await client.SendAsync(ApiJson.Post(
                $"/v1/events/{id}/attendance", new JoinEventRequest(null), "caller"));
            Assert.Equal(HttpStatusCode.OK, joined.StatusCode);
        }
        using var invalid = await client.SendAsync(ApiJson.Get("/v1/events/mine?scope=unknown", "caller"));
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        Assert.Equal([owned], (await Scope("hosting")).Select(row => row.Id));
        var participated = await Scope("participated");
        Assert.Equal(2, participated.Count);
        Assert.Contains(participated, item => item.Id == attended && item.MyAttendanceStatus == AttendanceStatus.Attending);
        Assert.Contains(participated, item => item.Id == requested && item.MyAttendanceStatus == AttendanceStatus.Requested);

        factory.Clock.Set(TestData.Now + Duration.FromDays(3));
        Assert.Equal([owned], (await Scope("hosting")).Select(row => row.Id));
        var past = Assert.Single(await Scope("participated"));
        Assert.Equal(attended, past.Id);
        Assert.False(past.CanUploadPhotos);

        async Task<IReadOnlyList<EventResponse>> Scope(string scope)
        {
            using var response = await client.SendAsync(ApiJson.Get($"/v1/events/mine?scope={scope}", "caller"));
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return (await response.Content.Read<EventMapResponse>())!.Items;
        }
    }

    [Fact]
    public async Task Participated_keeps_the_most_recent_past_events_when_the_page_is_truncated()
    {
        await factory.ResetAsync();
        using var client = factory.CreateClient();
        var originalId = await CreateAsync("host", "Past event seed", ApprovalMode.Open);
        using var joined = await client.SendAsync(ApiJson.Post(
            $"/v1/events/{originalId}/attendance", new JoinEventRequest(null), "attendee"));
        Assert.Equal(HttpStatusCode.OK, joined.StatusCode);

        var expected = await factory.WithDb(async db =>
        {
            var original = await db.Events.SingleAsync(row => row.Id == originalId);
            var attendee = await db.Users.Where(row => row.Subject == "attendee").Select(row => row.Id).SingleAsync();
            var recent = new List<Guid>();
            for (var index = 0; index < EventQueries.MapResultLimit; index++)
            {
                var id = Guid.NewGuid();
                var start = index < 3 ? TestData.Now - Duration.FromHours(20 - index) : TestData.Now - Duration.FromDays(3);
                var end = index < 3 ? TestData.Now - Duration.FromHours(1 + index) : TestData.Now - Duration.FromDays(2);
                db.Events.Add(new Event
                {
                    Id = id,
                    OwnerId = original.OwnerId,
                    Title = "Past event",
                    StartAt = start,
                    EndAt = end,
                    Address = original.Address,
                    Location = original.Location,
                    TimeZoneId = original.TimeZoneId,
                    ShareTokenHash = System.Security.Cryptography.SHA256.HashData(id.ToByteArray()),
                    Visibility = EventVisibility.Public,
                    ApprovalMode = ApprovalMode.Open,
                    Tags = [EventTag.Music],
                    CreatedAt = start,
                    UpdatedAt = start,
                });
                db.Attendances.Add(new Happengo.Api.Attendance.Attendance
                {
                    Id = Guid.NewGuid(),
                    EventId = id,
                    UserId = attendee,
                    Status = AttendanceStatus.Attending,
                    CreatedAt = start,
                });
                if (index < 3) recent.Add(id);
            }
            await db.SaveChangesAsync();
            return recent;
        });

        factory.Clock.Set(TestData.Now + Duration.FromDays(1));
        using var response = await client.SendAsync(ApiJson.Get("/v1/events/mine?scope=participated", "attendee"));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var page = (await response.Content.Read<EventMapResponse>())!;
        Assert.True(page.Truncated);
        Assert.Equal(EventQueries.MapResultLimit, page.Items.Count);
        Assert.Equal(new[] { originalId }.Concat(expected), page.Items.Take(4).Select(item => item.Id));
    }

    private async Task<Guid> CreateAsync(string owner, string title, ApprovalMode approvalMode)
    {
        var body = new CreateEventRequest
        {
            Title = title,
            Description = "Test",
            StartAt = TestData.Now.ToDateTimeOffset().AddHours(1),
            EndAt = TestData.Now.ToDateTimeOffset().AddHours(3),
            TimeZoneId = "Europe/Tallinn",
            Address = "Tallinn",
            Longitude = TestData.InsideLng,
            Latitude = TestData.InsideLat,
            Visibility = EventVisibility.Public,
            ApprovalMode = approvalMode,
            Tags = [EventTag.Music, EventTag.Food],
        };
        var response = await factory.CreateClient().SendAsync(ApiJson.Post("/v1/events", body, owner));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.Read<EventResponse>())!.Id;
    }
}
