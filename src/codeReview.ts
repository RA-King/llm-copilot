import { ChatMessage } from './llmProvider';

/**
 * Review of a selection or of the uncommitted changes, answered as findings
 * pinned to lines. The model is shown every line with the number it has in
 * the file as it now stands, so the numbers it quotes back can be trusted
 * without it having to count through diff hunks.
 */

export type FindingSeverity = 'error' | 'warning' | 'info';

export interface ReviewFinding {
  /** As the model wrote it; undefined when reviewing a single file. */
  file?: string;
  /** One-based. */
  line: number;
  severity: FindingSeverity;
  message: string;
}

const RANK: Record<FindingSeverity, number> = { info: 0, warning: 1, error: 2 };

/** Findings at least as severe as `minimum`; an unknown minimum keeps them all. */
export function atLeast<T extends { severity: FindingSeverity }>(findings: T[], minimum: string): T[] {
  const floor = RANK[minimum as FindingSeverity] ?? 0;
  return findings.filter(f => RANK[f.severity] >= floor);
}

/**
 * The last line a selection really covers. A selection made by dragging down
 * a run of whole lines ends at column 0 of the line below, which it does not
 * include.
 */
export function lastSelectedLine(start: { line: number }, end: { line: number; character: number }): number {
  return end.character === 0 && end.line > start.line ? end.line - 1 : end.line;
}

/** A unified diff that adds `text` as the new file `file`, for files git does not track yet. */
export function newFileDiff(file: string, text: string): string {
  if (text.includes('\0')) { return ''; }
  const body = text.replace(/\r\n/g, '\n').replace(/\n$/, '');
  const lines = body ? body.split('\n') : [];
  if (lines.length === 0) { return ''; }
  return `diff --git a/${file} b/${file}\nnew file mode 100644\n--- /dev/null\n+++ b/${file}\n` +
    `@@ -0,0 +1,${lines.length} @@\n${lines.map(l => `+${l}`).join('\n')}\n`;
}

/** Prefix each line with its one-based number, starting from `firstLine`. */
export function numberLines(code: string, firstLine: number): string {
  const lines = code.split('\n');
  const width = String(firstLine + lines.length - 1).length;
  return lines.map((l, i) => `${String(firstLine + i).padStart(width)} | ${l}`).join('\n');
}

/**
 * A unified diff rewritten so that every line still in the file carries its
 * new line number and removed lines are marked but unnumbered:
 *
 *   === src/app.ts
 *     41   unchanged
 *     42 + added
 *        - removed
 */
export function annotateDiff(diff: string): string {
  const out: string[] = [];
  let newLine = 0;
  // Lines still to come in the current hunk, old side and new side. While either
  // is above zero, "--- x" is a removed "-- x" (an SQL comment, say), not a header.
  let oldLeft = 0;
  let newLeft = 0;

  for (const line of diff.replace(/\r\n/g, '\n').split('\n')) {
    if (oldLeft > 0 || newLeft > 0) {
      if (line.startsWith('+')) { out.push(`${String(newLine++).padStart(5)} + ${line.slice(1)}`); newLeft--; continue; }
      if (line.startsWith('-')) { out.push(`      - ${line.slice(1)}`); oldLeft--; continue; }
      if (line.startsWith(' ') || line === '') {
        out.push(`${String(newLine++).padStart(5)}   ${line.slice(1)}`);
        oldLeft--; newLeft--;
        continue;
      }
      if (line.startsWith('\\')) { continue; }
      // Anything else means the hunk ended early; read it as a header.
      oldLeft = newLeft = 0;
    }

    if (line.startsWith('+++ ')) {
      const target = line.slice(4).replace(/^b\//, '');
      if (target !== '/dev/null') { out.push(`=== ${target}`); }
      continue;
    }

    const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk) {
      oldLeft = hunk[1] === undefined ? 1 : parseInt(hunk[1], 10);
      newLine = parseInt(hunk[2], 10);
      newLeft = hunk[3] === undefined ? 1 : parseInt(hunk[3], 10);
      out.push('   …');
    }
  }
  return out.join('\n');
}

const FORMAT =
  'Report each problem on its own line, exactly as:\n' +
  'path/to/file.ext:LINE: severity: message\n\n' +
  'severity is one of error, warning or info. LINE is the number shown beside the code. ' +
  'The message says what is wrong and what to do instead, in one or two sentences. ' +
  'Report real defects first — bugs, unhandled errors, security problems, races, wrong edge cases — ' +
  'then maintainability problems that matter. Do not comment on formatting or style a linter would catch, ' +
  'and do not praise. If there is nothing worth raising, reply with exactly: NO ISSUES';

export function buildReviewSelectionPrompt(code: string, language: string, file: string, firstLine: number): ChatMessage[] {
  return [
    { role: 'system', content: `You are a meticulous senior ${language} code reviewer.\n\n${FORMAT}` },
    { role: 'user', content: `Review this code from ${file}:\n\n${numberLines(code, firstLine)}` },
  ];
}

export function buildReviewChangesPrompt(annotatedDiff: string): ChatMessage[] {
  return [
    {
      role: 'system',
      content: 'You are a meticulous senior code reviewer reviewing uncommitted changes. ' +
        'Lines marked + were added, lines marked - were removed, the rest are unchanged context. ' +
        'Review only what the change introduces or breaks.\n\n' + FORMAT,
    },
    { role: 'user', content: `Review these changes:\n\n${annotatedDiff}` },
  ];
}

export function parseReviewFindings(reply: string): ReviewFinding[] {
  const findings: ReviewFinding[] = [];
  for (const raw of reply.split('\n')) {
    const line = raw.trim().replace(/^[-*•]\s+/, '').replace(/`/g, '');
    const m = /^(?:\[?([^\s:\]]+?)\]?:)?\s*(?:line\s+)?(\d+)\]?\s*[:\-–]\s*(error|warning|info|note|suggestion)\s*[:\-–]\s*(.+)$/i.exec(line);
    if (!m) { continue; }
    const severity = m[3].toLowerCase();
    findings.push({
      file: m[1] || undefined,
      line: parseInt(m[2], 10),
      severity: severity === 'error' || severity === 'warning' ? severity : 'info',
      message: m[4].trim(),
    });
  }
  return findings;
}
