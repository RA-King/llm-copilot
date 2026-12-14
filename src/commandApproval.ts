/**
 * Which agent commands run without asking. Rules use the same shape as
 * GitHub Copilot's terminal auto-approve setting: the key is a command prefix
 * or a /regex/, the value true to allow it or false to refuse it outright.
 *
 *   { "npm test": true, "git status": true, "rm": false, "/^git (log|diff)\\b/": true }
 *
 * A command line that chains several commands is allowed only if every one
 * of them is, and refused if any one of them is refused. Anything that
 * substitutes another command — $(…) or backticks — always asks.
 */

export type RuleVerdict = 'allow' | 'deny' | 'ask';

export type CommandRules = Record<string, boolean | null | undefined>;

/** Split a command line on ;, &&, ||, | and newlines, outside of quotes. */
export function splitCommandLine(line: string): string[] {
  const parts: string[] = [];
  let current = '';
  let quote: string | undefined;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      current += ch;
      if (ch === '\\' && quote === '"' && i + 1 < line.length) { current += line[++i]; }
      else if (ch === quote) { quote = undefined; }
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; current += ch; continue; }
    if (ch === '\\' && i + 1 < line.length) { current += ch + line[++i]; continue; }
    if (ch === ';' || ch === '\n' || ch === '|' || (ch === '&' && line[i + 1] === '&')) {
      if (current.trim()) { parts.push(current.trim()); }
      current = '';
      if ((ch === '|' || ch === '&') && line[i + 1] === ch) { i++; }
      continue;
    }
    current += ch;
  }
  if (current.trim()) { parts.push(current.trim()); }
  return parts;
}

function matches(command: string, rule: string): boolean {
  const regex = /^\/(.+)\/([a-z]*)$/.exec(rule);
  if (regex) {
    try { return new RegExp(regex[1], regex[2]).test(command); }
    catch { return false; }
  }
  const prefix = rule.trim();
  if (!prefix) { return false; }
  return command === prefix || command.startsWith(prefix + ' ');
}

function verdictFor(command: string, rules: CommandRules): RuleVerdict {
  let allowed = false;
  for (const [rule, value] of Object.entries(rules)) {
    if (value === null || value === undefined || !matches(command, rule)) { continue; }
    if (value === false) { return 'deny'; }
    allowed = true;
  }
  return allowed ? 'allow' : 'ask';
}

export function judgeCommand(line: string, rules: CommandRules): RuleVerdict {
  const parts = splitCommandLine(line);
  if (parts.length === 0) { return 'ask'; }
  const verdicts = parts.map(p => verdictFor(p, rules));
  if (verdicts.includes('deny')) { return 'deny'; }
  if (/\$\(|`/.test(line)) { return 'ask'; }
  return verdicts.every(v => v === 'allow') ? 'allow' : 'ask';
}
