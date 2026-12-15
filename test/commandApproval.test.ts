import { judgeCommand, splitCommandLine } from '../src/commandApproval';

describe('splitCommandLine', () => {
  it('splits on separators outside quotes', () => {
    expect(splitCommandLine('npm ci && npm test; git status | head -5')).toEqual(['npm ci', 'npm test', 'git status', 'head -5']);
  });

  it('keeps separators inside quotes', () => {
    expect(splitCommandLine(`grep "a && b" src; echo 'x|y'`)).toEqual(['grep "a && b" src', `echo 'x|y'`]);
  });

  it('treats || as one separator', () => {
    expect(splitCommandLine('make || true')).toEqual(['make', 'true']);
  });
});

describe('judgeCommand', () => {
  const rules = { 'npm test': true, 'git status': true, 'rm': false, '/^git (log|diff)\\b/': true };

  it('allows a command that starts with an allowed prefix', () => {
    expect(judgeCommand('npm test -- --watch=false', rules)).toBe('allow');
  });

  it('does not match a prefix in the middle of a word', () => {
    expect(judgeCommand('npm tests', rules)).toBe('ask');
    expect(judgeCommand('rmdir build', rules)).toBe('ask');
  });

  it('matches /regex/ keys', () => {
    expect(judgeCommand('git log --oneline', rules)).toBe('allow');
    expect(judgeCommand('git push', rules)).toBe('ask');
  });

  it('needs every part of a chain to be allowed', () => {
    expect(judgeCommand('git status && npm test', rules)).toBe('allow');
    expect(judgeCommand('git status && npm publish', rules)).toBe('ask');
  });

  it('refuses a chain with any refused part', () => {
    expect(judgeCommand('npm test && rm -rf build', rules)).toBe('deny');
  });

  it('always asks when a command is substituted in', () => {
    expect(judgeCommand('npm test $(cat args)', rules)).toBe('ask');
    expect(judgeCommand('git status `whoami`', rules)).toBe('ask');
  });

  it('lets a refusal win over an allowing rule', () => {
    expect(judgeCommand('npm test', { 'npm': true, 'npm test': false })).toBe('deny');
  });

  it('ignores null rules and broken regexes', () => {
    expect(judgeCommand('npm test', { 'npm test': null, '/(/': true })).toBe('ask');
  });
});
