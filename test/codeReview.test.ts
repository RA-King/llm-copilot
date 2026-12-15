import { numberLines, annotateDiff, parseReviewFindings, atLeast, lastSelectedLine, newFileDiff } from '../src/codeReview';

describe('numberLines', () => {
  it('numbers from the given line, padded', () => {
    expect(numberLines('a\nb', 9)).toBe(' 9 | a\n10 | b');
  });
});

describe('annotateDiff', () => {
  it('gives every surviving line its new number', () => {
    const diff = [
      'diff --git a/src/a.ts b/src/a.ts',
      'index 1..2 100644',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -10,3 +10,3 @@ function f() {',
      ' keep',
      '-old',
      '+new',
      ' tail',
    ].join('\n');
    expect(annotateDiff(diff)).toBe([
      '=== src/a.ts',
      '   …',
      '   10   keep',
      '      - old',
      '   11 + new',
      '   12   tail',
    ].join('\n'));
  });

  it('leaves out deleted files', () => {
    const diff = 'diff --git a/x b/x\ndeleted file mode 100644\n--- a/x\n+++ /dev/null\n@@ -1 +0,0 @@\n-gone';
    expect(annotateDiff(diff)).toBe('   …\n      - gone');
  });

  it('keeps removed and added lines that look like file headers', () => {
    const diff = [
      'diff --git a/q.sql b/q.sql',
      '--- a/q.sql',
      '+++ b/q.sql',
      '@@ -1,3 +1,3 @@',
      '--- old comment',
      '+++ counter',
      ' select 1;',
      ' from t;',
    ].join('\n');
    expect(annotateDiff(diff)).toBe([
      '=== q.sql',
      '   …',
      '      - -- old comment',
      '    1 + ++ counter',
      '    2   select 1;',
      '    3   from t;',
    ].join('\n'));
  });

  it('reads the next file after a hunk ends', () => {
    const diff = [
      'diff --git a/a b/a', '--- a/a', '+++ b/a', '@@ -1 +1 @@', '-x', '+y',
      '\\ No newline at end of file',
      'diff --git a/b b/b', '--- a/b', '+++ b/b', '@@ -5,0 +6,1 @@', '+z',
    ].join('\n');
    expect(annotateDiff(diff)).toBe(['=== a', '   …', '      - x', '    1 + y', '=== b', '   …', '    6 + z'].join('\n'));
  });
});

describe('parseReviewFindings', () => {
  it('reads the requested format and its common variations', () => {
    const findings = parseReviewFindings([
      'src/a.ts:12: error: Promise is not awaited.',
      '- `src/b.py:3: warning: Bare except hides errors.`',
      '40: suggestion: Name this constant.',
      '[src/c.go:7] - info - Consider a context timeout.',
      'Overall the change looks fine.',
    ].join('\n'));
    expect(findings).toEqual([
      { file: 'src/a.ts', line: 12, severity: 'error', message: 'Promise is not awaited.' },
      { file: 'src/b.py', line: 3, severity: 'warning', message: 'Bare except hides errors.' },
      { file: undefined, line: 40, severity: 'info', message: 'Name this constant.' },
      { file: 'src/c.go', line: 7, severity: 'info', message: 'Consider a context timeout.' },
    ]);
  });

  it('finds nothing in NO ISSUES', () => {
    expect(parseReviewFindings('NO ISSUES')).toEqual([]);
  });
});

describe('atLeast', () => {
  const findings = [
    { line: 1, severity: 'info' as const, message: 'a' },
    { line: 2, severity: 'warning' as const, message: 'b' },
    { line: 3, severity: 'error' as const, message: 'c' },
  ];

  it('keeps everything at info', () => {
    expect(atLeast(findings, 'info')).toHaveLength(3);
  });

  it('drops what is below the floor', () => {
    expect(atLeast(findings, 'warning').map(f => f.line)).toEqual([2, 3]);
    expect(atLeast(findings, 'error').map(f => f.line)).toEqual([3]);
  });

  it('keeps everything when the setting is not a severity', () => {
    expect(atLeast(findings, 'loud')).toHaveLength(3);
  });
});

describe('lastSelectedLine', () => {
  it('leaves out the line a whole-line selection stops at', () => {
    expect(lastSelectedLine({ line: 4 }, { line: 9, character: 0 })).toBe(8);
  });

  it('keeps a line the selection reaches into', () => {
    expect(lastSelectedLine({ line: 4 }, { line: 9, character: 3 })).toBe(9);
  });

  it('keeps a selection inside one line', () => {
    expect(lastSelectedLine({ line: 4 }, { line: 4, character: 0 })).toBe(4);
  });
});

describe('newFileDiff', () => {
  it('reads as an addition that annotateDiff numbers from 1', () => {
    const diff = newFileDiff('src/new.ts', 'one\ntwo\n');
    expect(annotateDiff(diff)).toBe('=== src/new.ts\n   …\n    1 + one\n    2 + two');
  });

  it('skips empty and binary files', () => {
    expect(newFileDiff('a', '')).toBe('');
    expect(newFileDiff('a', 'PNG\0\0')).toBe('');
  });
});
