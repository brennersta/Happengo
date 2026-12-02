using System.Text.RegularExpressions;

namespace Happengo.Api.Identity.Profile;

internal static class VerificationRules
{
    internal static bool IsType(string? type) => type is "business" or "organization" or "person";

    internal static bool IsLabel(string? label) =>
        label is { Length: >= 2 and <= 40 }
        && !Regex.IsMatch(label, @"(?i)://|\bwww\.|\b[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b")
        && !label.Any(char.IsControl);
}
