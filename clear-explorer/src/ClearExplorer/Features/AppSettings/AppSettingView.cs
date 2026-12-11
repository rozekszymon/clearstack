namespace ClearExplorer.Features.AppSettings;

/// <summary>One setting; <see cref="Value"/> is null when the setting is masked.</summary>
internal sealed record AppSettingView(string Name, string? Value, SettingKind Kind, bool Masked);
