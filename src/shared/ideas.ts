import type { Locale } from './types.ts';

/**
 * Suggestions for the year bingo and for goal lists, grouped by theme.
 * Plain data: to add an idea, add a pair here; to add a theme, add an entry.
 * Keep ideas short, they have to fit a bingo square on a phone.
 */
export interface IdeaTheme {
  id: string;
  /** Life areas fit goals and bingo; editions are lighter, themed bingo cards. */
  kind: 'area' | 'edition';
  name: Record<Locale, string>;
  /** [German, English] */
  ideas: readonly (readonly [string, string])[];
}

export const IDEA_THEMES: readonly IdeaTheme[] = [
  {
    id: 'money',
    kind: 'area',
    name: { de: 'Geld', en: 'Money' },
    ideas: [
      ['Notgroschen aufbauen', 'Build an emergency fund'],
      ['Einen Monat alle Ausgaben notieren', 'Track every expense for a month'],
      ['Ungenutzte Abos kündigen', 'Cancel unused subscriptions'],
      ['Eine Woche ohne Impulskäufe', 'A week without impulse buys'],
      ['Sparbetrag automatisch überweisen', 'Automate a savings transfer'],
      ['Steuererklärung früh abgeben', 'File taxes early'],
      ['Stromtarif vergleichen', 'Compare energy tariffs'],
      ['Für einen Wunsch gezielt sparen', 'Save up for one wish'],
      ['Fünf Dinge verkaufen', 'Sell five things'],
      ['Versicherungen durchsehen', 'Review your insurance'],
      ['Eine Schuld abbezahlen', 'Pay off one debt'],
      ['Geschenke übers Jahr einplanen', 'Budget for gifts all year'],
    ],
  },
  {
    id: 'home',
    kind: 'area',
    name: { de: 'Zuhause', en: 'Home' },
    ideas: [
      ['Einen Raum ausmisten', 'Declutter one room'],
      ['Etwas selbst reparieren', 'Fix something yourself'],
      ['Kleidung spenden', 'Donate clothes'],
      ['Alle Fotos sichern', 'Back up all photos'],
      ['Eine Wand neu streichen', 'Repaint a wall'],
      ['Kräuter ziehen', 'Grow herbs'],
      ['Leseecke einrichten', 'Set up a reading nook'],
      ['Kabelsalat ordnen', 'Tame the cable mess'],
      ['Bilder endlich aufhängen', 'Hang up those pictures'],
      ['Vorratsschrank leer kochen', 'Cook the pantry empty'],
      ['Wichtige Papiere sortieren', 'Sort important papers'],
      ['Schlafzimmer gemütlich machen', 'Make the bedroom cosy'],
    ],
  },
  {
    id: 'habits',
    kind: 'area',
    name: { de: 'Gewohnheiten', en: 'Habits' },
    ideas: [
      ['30 Tage am Stück Tagebuch', 'Journal 30 days in a row'],
      ['Jeden Tag kurz nach draußen', 'Step outside every day'],
      ['Morgens erst Wasser, dann Kaffee', 'Water before coffee'],
      ['Handy nachts aus dem Schlafzimmer', 'Phone out of the bedroom at night'],
      ['Abends zehn Minuten aufräumen', 'Tidy ten minutes each evening'],
      ['Vor dem Schlafen lesen', 'Read before sleep'],
      ['Sonntags die Woche planen', 'Plan the week on Sundays'],
      ['Feste Schlafenszeit finden', 'Find a steady bedtime'],
      ['Einen bildschirmfreien Abend pro Woche', 'One screen-free evening a week'],
      ['Täglich fünf Minuten dehnen', 'Stretch five minutes a day'],
      ['Mittagspause ohne Handy', 'Lunch without the phone'],
      ['Jeden Monat Rückblick halten', 'Review every month'],
    ],
  },
  {
    id: 'career',
    kind: 'area',
    name: { de: 'Beruf', en: 'Career' },
    ideas: [
      ['Lebenslauf auffrischen', 'Refresh your CV'],
      ['Einen Kurs abschließen', 'Finish a course'],
      ['Gehaltsgespräch führen', 'Ask for a raise'],
      ['Eine Aufgabe abgeben', 'Hand over a task'],
      ['Erfolge das Jahr über notieren', 'Keep a list of wins'],
      ['Um ehrliches Feedback bitten', 'Ask for honest feedback'],
      ['Arbeitsplatz neu einrichten', 'Rework your desk'],
      ['Jemanden fachlich kennenlernen', 'Meet someone in your field'],
      ['Feierabend wirklich einhalten', 'Really stop at closing time'],
      ['Etwas vor Leuten vorstellen', 'Present something to people'],
      ['Ein eigenes Projekt zeigen', 'Show a project of your own'],
      ['Den ganzen Urlaub nehmen', 'Take all your days off'],
    ],
  },
  {
    id: 'relationships',
    kind: 'area',
    name: { de: 'Beziehungen', en: 'Relationships' },
    ideas: [
      ['Für Freunde kochen', 'Cook for friends'],
      ['Alte Freundschaft auffrischen', 'Revive an old friendship'],
      ['Familie nach Geschichten fragen', 'Ask family for their stories'],
      ['Spieleabend geben', 'Host a game night'],
      ['Einen Brief von Hand schreiben', 'Write a letter by hand'],
      ['Geburtstage nicht vergessen', 'Remember the birthdays'],
      ['Gemeinsamer Ausflug', 'A day trip together'],
      ['Nachbarn kennenlernen', 'Get to know the neighbours'],
      ['Einmal im Monat anrufen', 'Call once a month'],
      ['Ein Wochenende zu zweit', 'A weekend for two'],
      ['Einen Streit klären', 'Settle an argument'],
      ['Etwas Neues zusammen lernen', 'Learn something together'],
    ],
  },
  {
    id: 'growth',
    kind: 'area',
    name: { de: 'Persönliches Wachstum', en: 'Personal growth' },
    ideas: [
      ['12 Bücher lesen', 'Read 12 books'],
      ['50 neue Vokabeln lernen', 'Learn 50 new words'],
      ['Etwas wagen, das Angst macht', 'Do something that scares you'],
      ['Öfter Nein sagen', 'Say no more often'],
      ['Ein Instrument ausprobieren', 'Try an instrument'],
      ['Einen Vortrag besuchen', 'Go to a talk'],
      ['Eine alte Fähigkeit auffrischen', 'Brush up an old skill'],
      ['Eigene Werte aufschreiben', 'Write down your values'],
      ['Einen Erste-Hilfe-Kurs machen', 'Take a first aid course'],
      ['Um Hilfe bitten', 'Ask for help'],
      ['Etwas Angefangenes beenden', 'Finish something you started'],
      ['Brief an mich in einem Jahr', 'Letter to me in a year'],
    ],
  },
  {
    id: 'creative',
    kind: 'edition',
    name: { de: 'Kreativ', en: 'Creative' },
    ideas: [
      ['Ein Skizzenbuch füllen', 'Fill a sketchbook'],
      ['Etwas töpfern', 'Make some pottery'],
      ['Eine Kurzgeschichte schreiben', 'Write a short story'],
      ['Einen Tag lang fotografieren', 'Take photos for a day'],
      ['Etwas nähen oder stricken', 'Sew or knit something'],
      ['Ein Bild in Öl oder Acryl malen', 'Paint in oil or acrylic'],
      ['Karten selbst gestalten', 'Make your own cards'],
      ['Eine Collage kleben', 'Make a collage'],
      ['Ein Lied lernen', 'Learn a song'],
      ['Etwas aus Holz bauen', 'Build something from wood'],
      ['Ein Fotobuch gestalten', 'Design a photo book'],
      ['Kreativprojekt abschließen', 'Finish a creative project'],
    ],
  },
  {
    id: 'travel',
    kind: 'edition',
    name: { de: 'Reisen', en: 'Travel' },
    ideas: [
      ['Zugfahrt an einen neuen Ort', 'Take a train somewhere new'],
      ['Eine Nacht im Zelt', 'A night in a tent'],
      ['Stadt in der Nähe erkunden', 'Explore a nearby town'],
      ['Ans Meer fahren', 'Go to the sea'],
      ['Tourist in der eigenen Stadt', 'Be a tourist at home'],
      ['Ein neues Land besuchen', 'Visit a new country'],
      ['Mit Einheimischen essen', 'Eat with locals'],
      ['Eine Burg oder Ruine sehen', 'See a castle or ruin'],
      ['Wandern mit Aussicht', 'Hike to a view'],
      ['Mit nur einem Rucksack los', 'Travel with one backpack'],
      ['Postkarten verschicken', 'Send postcards'],
      ['Spontaner Wochenendausflug', 'Spontaneous weekend away'],
    ],
  },
  {
    id: 'joys',
    kind: 'edition',
    name: { de: 'Kleine Freuden', en: 'Little joys' },
    ideas: [
      ['Sonnenaufgang sehen', 'Watch a sunrise'],
      ['Sterne beobachten', 'Go stargazing'],
      ['Picknick im Park', 'Picnic in the park'],
      ['Neues Café entdecken', 'Discover a new café'],
      ['Ein Album am Stück hören', 'Listen to a whole album'],
      ['Frische Blumen kaufen', 'Buy fresh flowers'],
      ['Im Regen spazieren', 'Walk in the rain'],
      ['Frühstück im Bett', 'Breakfast in bed'],
      ['Ein Eis im Winter', 'Ice cream in winter'],
      ['Lieblingsfilm der Kindheit', 'Favourite childhood film'],
      ['Barfuß durchs Gras', 'Barefoot on the grass'],
      ['Etwas Saisonales backen', 'Bake something seasonal'],
    ],
  },
  {
    id: 'self-love',
    kind: 'edition',
    name: { de: 'Selbstliebe', en: 'Self love' },
    ideas: [
      ['Ein Tag ganz ohne Pläne', 'A day with no plans'],
      ['Massage gönnen', 'Get a massage'],
      ['Ein Kompliment annehmen', 'Accept a compliment'],
      ['Zehn Stärken aufschreiben', 'List ten strengths'],
      ['Langes Bad nehmen', 'Take a long bath'],
      ['Etwas Schönes tragen, einfach so', 'Dress up for no reason'],
      ['Social Media ausmisten', 'Clean up your feeds'],
      ['Ohne schlechtes Gewissen ausruhen', 'Rest without guilt'],
      ['Lieblingsessen nur für mich', 'Favourite meal just for me'],
      ['Eine Grenze setzen', 'Set a boundary'],
      ['Playlist, die gut tut', 'A playlist that feels good'],
      ['Mir selbst verzeihen', 'Forgive myself'],
    ],
  },
  {
    id: 'kindness',
    kind: 'edition',
    name: { de: 'Freundlichkeit', en: 'Kindness' },
    ideas: [
      ['Fremden ein Kompliment machen', 'Compliment a stranger'],
      ['Einen Tag ehrenamtlich helfen', 'Volunteer for a day'],
      ['Jemandem einen Kaffee ausgeben', 'Buy someone a coffee'],
      ['Müll im Park sammeln', 'Pick up litter in the park'],
      ['Blut spenden', 'Donate blood'],
      ['Gute Bewertung schreiben', 'Write a kind review'],
      ['Beim Umzug helfen', 'Help someone move'],
      ['Danke sagen, ausführlich', 'Say a proper thank you'],
      ['Kuchen für Kollegen', 'Cake for colleagues'],
      ['Für etwas Gutes spenden', 'Give to a good cause'],
      ['Ein Buch weitergeben', 'Pass on a book'],
      ['Jemandem richtig zuhören', 'Really listen to someone'],
    ],
  },
  {
    id: 'solo',
    kind: 'edition',
    name: { de: 'Dates mit mir', en: 'Solo dates' },
    ideas: [
      ['Allein ins Kino', 'Cinema on my own'],
      ['Allein schön essen gehen', 'Dinner out on my own'],
      ['Museum besuchen', 'Visit a museum'],
      ['Nachmittag in der Buchhandlung', 'An afternoon in a bookshop'],
      ['Konzert ohne Begleitung', 'A concert on my own'],
      ['Mit Buch ins Café', 'Café with a book'],
      ['Flohmarkt durchstöbern', 'Browse a flea market'],
      ['Botanischer Garten', 'Botanical garden'],
      ['Eine Nacht im Hotel', 'A night in a hotel'],
      ['Theaterstück ansehen', 'See a play'],
      ['Eine Therme besuchen', 'Visit a thermal bath'],
      ['Rad schnappen und losfahren', 'Take the bike and go'],
    ],
  },
  {
    id: 'healthy',
    kind: 'edition',
    name: { de: 'Gesund', en: 'Healthy' },
    ideas: [
      ['Neue Sportart testen', 'Try a new sport'],
      ['15 km an einem Tag gehen', 'Walk 15 km in a day'],
      ['Draußen schwimmen', 'Swim outdoors'],
      ['Vorsorgetermine machen', 'Book your check-ups'],
      ['Neues Gemüse probieren', 'Try a new vegetable'],
      ['Eine Woche lang selbst kochen', 'Cook at home for a week'],
      ['Yogastunde ausprobieren', 'Try a yoga class'],
      ['Treppe statt Aufzug, einen Monat', 'Stairs, not lifts, for a month'],
      ['Tanzen gehen', 'Go dancing'],
      ['Eine Woche früh ins Bett', 'Early to bed for a week'],
      ['Zum Zahnarzt gehen', 'Go to the dentist'],
      ['Neues gesundes Rezept meistern', 'Master a new healthy recipe'],
    ],
  },
];

export function ideasOf(theme: IdeaTheme, locale: Locale): string[] {
  return theme.ideas.map(([de, en]) => (locale === 'en' ? en : de));
}

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Up to `count` random ideas that are not in `taken`: from the given theme
 * first, then from all others once that theme is used up.
 */
export function randomIdeas(
  themeId: string,
  locale: Locale,
  taken: ReadonlySet<string>,
  count: number,
  random: () => number = Math.random,
): string[] {
  const own = IDEA_THEMES.filter((theme) => theme.id === themeId);
  const others = IDEA_THEMES.filter((theme) => theme.id !== themeId);
  return [own, others]
    .flatMap((themes) => shuffled(themes.flatMap((theme) => ideasOf(theme, locale)), random))
    .filter((idea) => !taken.has(idea))
    .slice(0, Math.max(0, count));
}

/** The year a new goal list is for: from October on, people plan the next one. */
export function goalYear(today: Date): number {
  return today.getMonth() >= 9 ? today.getFullYear() + 1 : today.getFullYear();
}
