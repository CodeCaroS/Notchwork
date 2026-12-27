import { describe, expect, it } from 'vitest';
import { goalYear, IDEA_THEMES, ideasOf, randomIdeas } from '../../src/shared/ideas.ts';

const all = (locale: 'de' | 'en') => IDEA_THEMES.flatMap((theme) => ideasOf(theme, locale));

describe('idea lists', () => {
  it.each(['de', 'en'] as const)('has filled, short and unique %s ideas', (locale) => {
    const ideas = all(locale);
    expect(new Set(ideas).size).toBe(ideas.length);
    for (const idea of ideas) {
      expect(idea.trim()).toBe(idea);
      expect(idea.length).toBeGreaterThan(0);
      expect(idea.length).toBeLessThanOrEqual(40);
    }
  });

  it('draws from the chosen theme first and only then from others', () => {
    const money = ideasOf(IDEA_THEMES[0], 'de');
    expect(new Set(randomIdeas('money', 'de', new Set(), money.length))).toEqual(new Set(money));
    const more = randomIdeas('money', 'de', new Set(), money.length + 3);
    expect(more.slice(0, money.length).every((idea) => money.includes(idea))).toBe(true);
    expect(more.slice(money.length).some((idea) => money.includes(idea))).toBe(false);
  });

  it('never repeats an idea or offers one in use, and never goes past what it has', () => {
    const taken = new Set(all('en').slice(0, 5));
    const drawn = randomIdeas('home', 'en', taken, 10_000);
    expect(new Set(drawn).size).toBe(drawn.length);
    expect(drawn.length).toBe(all('en').length - taken.size);
    expect(drawn.some((idea) => taken.has(idea))).toBe(false);
    expect(randomIdeas('home', 'en', taken, -1)).toEqual([]);
  });

  it('names the next year from October on, by the local date', () => {
    expect(goalYear(new Date(2026, 8, 30))).toBe(2026);
    expect(goalYear(new Date(2026, 9, 1))).toBe(2027);
    expect(goalYear(new Date(2027, 0, 1))).toBe(2027);
  });
});
