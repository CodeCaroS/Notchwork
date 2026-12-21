import type { EntryType } from '../shared/types.ts';

export interface ParsedEntry {
  type: EntryType;
  content: string;
  priority: boolean;
  done: boolean;
}

/**
 * Parses one rapid-log line. A leading signifier overrides the chosen type:
 *   "- " note, "o " event, ". " task, "* " priority task, "x " task already done.
 * Signifiers can be combined with priority, e.g. "* o Zahnarzt" or "o * Zahnarzt".
 * Returns null when nothing is left to save.
 */
export function parseRapidLog(
  raw: string,
  defaults: { type: EntryType; priority: boolean },
): ParsedEntry | null {
  let rest = raw.trim();
  let type = defaults.type;
  let priority = defaults.priority;
  let done = false;

  for (let i = 0; i < 2; i++) {
    const match = /^([-oO.*xX])(?:\s+|$)/.exec(rest);
    if (!match) break;
    const sign = match[1];
    if (sign === '*') priority = true;
    else if (sign === '-') type = 'note';
    else if (sign === 'o' || sign === 'O') type = 'event';
    else if (sign === '.') type = 'task';
    else {
      type = 'task';
      done = true;
    }
    rest = rest.slice(match[0].length).trim();
  }

  if (!rest) return null;
  return { type, content: rest, priority, done };
}
