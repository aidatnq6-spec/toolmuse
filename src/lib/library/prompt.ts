/**
 * The template's starter prompt for a copy unpacked in Claude's cache rather than installed as a skill:
 * a leading `/skill-name` would not find it (or would run an installed copy of another version).
 */
export function starterForCache(starterPrompt: string, skillDir: string): string {
  const rest = starterPrompt.trim().replace(/^\/\S+\s*/, "");
  const lead = `Làm theo hướng dẫn trong ${skillDir}/SKILL.md (không dùng skill cùng tên đã cài trong ~/.claude/skills).`;
  return rest ? `${lead} ${rest}` : lead;
}
