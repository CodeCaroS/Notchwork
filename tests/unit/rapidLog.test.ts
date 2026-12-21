import { describe, expect, it } from 'vitest';
import { parseRapidLog } from '../../src/lib/rapidLog.ts';

const task = { type: 'task' as const, priority: false };

describe('parseRapidLog', () => {
  it('keeps plain text as the chosen type', () => {
    expect(parseRapidLog('Rechnung bezahlen', task)).toEqual({
      type: 'task',
      content: 'Rechnung bezahlen',
      priority: false,
      done: false,
    });
    expect(parseRapidLog('Treffen', { type: 'event', priority: true })).toMatchObject({
      type: 'event',
      priority: true,
    });
  });

  it.each([
    ['- Idee', 'note', 'Idee'],
    ['o Zahnarzt', 'event', 'Zahnarzt'],
    ['O Zahnarzt', 'event', 'Zahnarzt'],
    ['. Einkaufen', 'task', 'Einkaufen'],
  ])('reads the signifier in %j', (raw, type, content) => {
    expect(parseRapidLog(raw, { type: 'note', priority: false })).toMatchObject({ type, content });
  });

  it('marks priority and done', () => {
    expect(parseRapidLog('* Geschenk', task)).toMatchObject({ priority: true, content: 'Geschenk' });
    expect(parseRapidLog('x Wäsche', task)).toMatchObject({ type: 'task', done: true, content: 'Wäsche' });
  });

  it('combines a type with priority in either order', () => {
    expect(parseRapidLog('o * Feier', task)).toMatchObject({ type: 'event', priority: true, content: 'Feier' });
    expect(parseRapidLog('* o Feier', task)).toMatchObject({ type: 'event', priority: true, content: 'Feier' });
  });

  it('needs a space after the signifier', () => {
    expect(parseRapidLog('-5 Grad', task)).toMatchObject({ type: 'task', content: '-5 Grad' });
    expect(parseRapidLog('Oma anrufen', task)).toMatchObject({ type: 'task', content: 'Oma anrufen' });
  });

  it('trims whitespace and returns null for nothing to save', () => {
    expect(parseRapidLog('   Brot  ', task)?.content).toBe('Brot');
    expect(parseRapidLog('', task)).toBeNull();
    expect(parseRapidLog('   ', task)).toBeNull();
    expect(parseRapidLog('o ', task)).toBeNull();
    expect(parseRapidLog('* x  ', task)).toBeNull();
  });
});
