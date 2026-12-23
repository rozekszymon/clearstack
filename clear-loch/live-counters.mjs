import { codexUsage } from './usage-codex.mjs';
import { geminiUsage } from './usage-gemini.mjs';
import { claudeUsage } from './usage-claude.mjs';

// Only inspect the locally launched, active terminal's own telemetry.
// The provider total and the remaining-context gauge measure different things.
export async function readCounters(rooms, starts, projects = []) {
  await Promise.all(
    rooms
      .filter((r) => !r.external)
      .flatMap((r) =>
        r.members.map(async (m) => {
          if (!['running', 'waiting'].includes(m.state)) return;
          const meter = m.id.startsWith('codex')
            ? codexUsage
            : m.id.startsWith('gemini')
              ? geminiUsage
              : m.id.startsWith('claude')
                ? claudeUsage
                : null;
          if (!meter) return;
          const entry = starts?.get(r.id + '/' + m.id);
          const started = entry?.startedAt ?? r.created;
          const result = await meter(
            r.id,
            m.id,
            started,
            projects.find((p) => p.id === r.project)?.path,
            entry?.account,
          ).catch(() => null);
          if (result)
            m.usage = {
              ...result,
              remaining: result.remaining ?? m.usage?.remaining ?? null,
              source: 'local',
            };
        }),
      ),
  );
  return rooms;
}
