namespace Happengo.Api.Events;

internal static class EventLanguages
{
    public const string Error = "Event languages must be en, et, pt-BR, or ru.";

    public static bool TryNormalize(IEnumerable<string>? input, out List<string> languages)
    {
        languages = [];
        foreach (var language in input ?? [])
        {
            var code = language?.Trim().ToLowerInvariant() switch
            {
                "en" => "en",
                "et" => "et",
                "pt-br" => "pt-BR",
                "ru" => "ru",
                _ => null,
            };
            if (code is null) return false;
            if (!languages.Contains(code)) languages.Add(code);
        }

        return true;
    }
}
