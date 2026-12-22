using ClearExplorer.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace ClearExplorer.Tests.Configuration;

/// <summary>The switches, used the way the README shows them, reach the options of the built app.</summary>
public sealed class CommandLineTests
{
    [Theory]
    [InlineData("--read-only")]
    [InlineData("--port 5103 --read-only")]
    [InlineData("--read-only --port 5103")]
    [InlineData("--read-only --no-browser")]
    [InlineData("--read-only true")]
    [InlineData("--READ-ONLY")]
    public async Task Read_only_switches_writes_off(string commandLine) =>
        Assert.True((await OptionsOf(commandLine)).ReadOnly);

    [Theory]
    [InlineData("--no-browser")]
    [InlineData("--no-browser --port 5103")]
    public async Task No_browser_only_prints_the_link(string commandLine)
    {
        var options = await OptionsOf(commandLine);

        Assert.True(options.NoBrowser);
        Assert.False(options.ReadOnly);
    }

    [Fact]
    public async Task A_flag_does_not_swallow_the_next_switch()
    {
        var options = await OptionsOf("--read-only --port 5103");

        Assert.Equal(5103, options.Port);
    }

    [Theory]
    [InlineData("")]
    [InlineData("--port 5103")]
    [InlineData("--read-only false")]
    public async Task Writes_stay_on_without_the_flag(string commandLine) =>
        Assert.False((await OptionsOf(commandLine)).ReadOnly);

    private static async Task<ClearExplorerOptions> OptionsOf(string commandLine)
    {
        ArgumentNullException.ThrowIfNull(commandLine);
        await using var app = AppHost.Build(commandLine.Split(' ', StringSplitOptions.RemoveEmptyEntries));
        return app.Services.GetRequiredService<IOptions<ClearExplorerOptions>>().Value;
    }
}
