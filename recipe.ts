export type Line =
  | { kind: "titre"; text: string }
  | { kind: "libre"; text: string }
  | { kind: "dose"; before: string; amount: string; after: string; note?: string };

const GLYPHS: Record<string, number> = { "½": 1 / 2, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 1 / 4, "¾": 3 / 4, "⅛": 1 / 8 };
const WORDS: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, douze: 12 };

const G = "[½⅓⅔¼¾⅛]";
const DIGITS = `(?:\\d+(?:\\s+(?:et\\s+)?|\\s*\\+\\s*)\\d+\\s*[/⁄]\\s*\\d+|\\d+\\s*[/⁄]\\s*\\d+|\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+|\\d+(?:[.,]\\d+)?(?:\\s*(?:et\\s+)?${G})?|${G})`;
const WORD = `(?:(?:un|une)\\s+(?:demie?|quart)(?![\\p{L}])|(?:${Object.keys(WORDS).join("|")})(?![\\p{L}-])(?!\\s+peu(?![\\p{L}])))`;
const QTY = `(?:${DIGITS}|${WORD})`;
const RANGE = `(${QTY})(?:(\\s*[-–]\\s*|\\s+(?:à|a|ou)\\s+)(${DIGITS}))?`;

const START = new RegExp(`^${RANGE}`, "iu");
const AFTER_COLON = new RegExp(`^(.*?\\s*:\\s*)${RANGE}(.*)$`, "iu");
const AT_END = new RegExp(`^(.*?[^\\d\\s.,/]\\s+)(${DIGITS})(?:(\\s*[-–]\\s*)(${DIGITS}))?(\\s*(?:kg|g|mg|l|dl|cl|ml))$`, "iu");

const METRIC = /^\s*(kilogrammes?|kilos?|kg|milligrammes?|mg|grammes?|gr|g|millilitres?|ml|centilitres?|cl|décilitres?|dl|litres?|l)(?![\p{L}])/iu;

function toNumber(raw: string): number {
  const s = raw.trim().toLowerCase();
  if (/^(un|une)\s+demi/.test(s)) return 0.5;
  if (/^(un|une)\s+quart/.test(s)) return 0.25;
  if (s in WORDS) return WORDS[s]!;
  const mixed = s.match(/^(\d+)(?:\s+(?:et\s+)?|\s*\+\s*)(\d+)\s*[/⁄]\s*(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const fraction = s.match(/^(\d+)\s*[/⁄]\s*(\d+)$/);
  if (fraction) return Number(fraction[1]) / Number(fraction[2]);
  const glyph = s.match(new RegExp(G))?.[0];
  const whole = s.replace(new RegExp(`(et)?\\s*${G}`), "").replace(/[ \u00a0\u202f]/g, "").replace(",", ".");
  return Number(whole || 0) + (glyph ? GLYPHS[glyph]! : 0);
}

const decimal = (n: number, digits = 2) => n.toLocaleString("fr-FR", { maximumFractionDigits: digits });

/** Cuillères, œufs, pommes… : on arrondit à des fractions qu'on sait mesurer. */
function kitchen(n: number): { text: string; value: number } {
  if (n >= 10) return { text: decimal(Math.round(n), 0), value: Math.round(n) };
  const steps: [number, string][] = [[0, ""], [1 / 4, "¼"], [1 / 3, "⅓"], [1 / 2, "½"], [2 / 3, "⅔"], [3 / 4, "¾"], [1, ""]];
  let whole = Math.floor(n);
  let [part, glyph] = steps.reduce((best, s) => (Math.abs(s[0] - (n - whole)) < Math.abs(best[0] - (n - whole)) ? s : best));
  if (part === 1) { whole += 1; part = 0; }
  if (whole === 0 && part === 0 && n > 0) { part = 1 / 4; glyph = "¼"; }
  const text = [whole || (glyph ? "" : "0"), glyph].filter(Boolean).join(" ");
  return { text, value: whole + part };
}

const round = (n: number) => (n >= 100 ? Math.round(n / 5) * 5 : n >= 10 ? Math.round(n) : Math.round(n * 10) / 10);

/** Grammes et litres : on choisit l'unité la plus lisible. */
function metric(values: number[], unit: string): { numbers: string[]; unit: string } {
  const u = unit.toLowerCase();
  const mass = /^(k|mg|milligr|g)/.test(u);
  const factor = /^(kg|kilo)/.test(u) ? 1000 : /^(mg|milligr)/.test(u) ? 0.001 : mass ? 1
    : /^(cl|centi)/.test(u) ? 10 : /^(dl|déci)/.test(u) ? 100 : /^(ml|milli)/.test(u) ? 1 : 1000;
  const base = values.map((v) => v * factor);
  const top = Math.max(...base);
  const [out, size] = mass
    ? top >= 1000 ? ["kg", 1000] as const : top < 1 ? ["mg", 0.001] as const : ["g", 1] as const
    : top >= 1000 ? ["l", 1000] as const : top >= 100 || factor === 10 || factor >= 100 ? ["cl", 10] as const : ["ml", 1] as const;
  return { numbers: base.map((v) => decimal(size === 1000 ? v / size : round(v / size))), unit: out };
}

const NOUNS = "cuillère cuiller cuillerée pincée gousse sachet tranche verre tasse brin branche feuille boîte boite pot bol noix noisette botte bouquet filet trait goutte paquet brique tablette carré rouleau pavé escalope cuisse blanc jaune œuf oeuf pomme poire banane orange citron tomate oignon échalote carotte courgette aubergine poivron poireau pêche abricot fraise champignon yaourt biscuit steak saucisse avocat concombre navet".split(" ");
const ADJECTIVES = "petit petite gros grosse grand grande beau belle bon bonne".split(" ");
const PLURAL_ODD: Record<string, string> = { beau: "beaux" };

/** Accorde le premier nom (et l'adjectif qui le précède) avec la quantité. */
function agree(rest: string, value: number): string {
  const plural = value >= 2;
  const inflect = (word: string, list: string[]) => {
    const lower = word.toLowerCase();
    const single = list.find((w) => w === lower || (PLURAL_ODD[w] ?? (/[sx]$/.test(w) ? w : `${w}s`)) === lower);
    if (!single) return null;
    const next = plural ? PLURAL_ODD[single] ?? (/[sx]$/.test(single) ? single : `${single}s`) : single;
    return word[0] + next.slice(1);
  };
  return rest.replace(/^(\s*)([\p{L}]+)(\s+)?([\p{L}]+)?/u, (all, lead, first, gap = "", second = "") => {
    const adjective = inflect(first, ADJECTIVES);
    if (adjective) return lead + adjective + gap + (inflect(second, NOUNS) ?? second);
    const noun = inflect(first, NOUNS);
    return noun ? lead + noun + gap + second : all;
  });
}

function dose(before: string, rawA: string, sep: string | undefined, rawB: string | undefined, after: string, ratio: number): Line {
  // Recette inchangée : on ne retouche rien.
  if (ratio === 1) return { kind: "dose", before, amount: rawA + (rawB ? sep + rawB : ""), after };
  const values = [rawA, rawB].filter((r): r is string => !!r).map((r) => toNumber(r) * ratio);
  if (values.some((v) => !Number.isFinite(v))) return { kind: "libre", text: before + rawA + after };
  // « un quart de litre » devient « 25 cl », « un demi-citron » devient « 2 citrons ».
  if (/^(un|une)\s+(demi|quart)/i.test(rawA)) after = after.replace(/^(?:-|\s+de\s+|\s+d['’]|\s+)/i, " ");
  const join = sep && /[-–]/.test(sep) ? "–" : ` ${sep?.trim()} `;

  const unit = after.match(METRIC);
  if (unit) {
    const m = metric(values, unit[1]!);
    return { kind: "dose", before, amount: `${[...new Set(m.numbers)].join(join)} ${m.unit}`, after: after.slice(unit[0].length) };
  }
  const rounded = values.map(kitchen);
  const last = rounded[rounded.length - 1]!.value;
  const egg = /^\s*(?:(?:petit|gros|grand)s?\s+)?(?:œuf|oeuf)/iu.test(after);
  return {
    kind: "dose", before,
    amount: [...new Set(rounded.map((r) => r.text))].join(join),
    after: agree(after, last),
    note: egg && !Number.isInteger(last) ? `soit ${Math.max(1, Math.round(last))} en arrondissant` : undefined,
  };
}

export const SERVINGS = /^\s*(?:ingrédients\s*)?\(?\s*(?:pour\s+)?(\d{1,3})\s*(?:personnes?|pers\.?|parts?|convives?)\s*\)?\s*:?\s*$|^\s*(?:ingrédients\s+)?pour\s+(\d{1,3})\s*:?\s*$/imu;

export function convert(text: string, ratio: number): Line[] {
  return text.split("\n").flatMap((raw): Line[] => {
    const line = raw.replace(/^\s*(?:[-–—•*·▢□☐✓]+\s*)+/u, "").replace(/\s+/g, " ").trim();
    if (!line || SERVINGS.test(line) || /^ingrédients\s*:?$/i.test(line)) return [];
    let m = line.match(START);
    if (m) return [dose("", m[1]!, m[2], m[3], line.slice(m[0].length), ratio)];
    m = line.match(AFTER_COLON);
    if (m) return [dose(m[1]!, m[2]!, m[3], m[4], m[5]!, ratio)];
    m = line.match(AT_END);
    if (m) return [dose(m[1]!, m[2]!, m[3], m[4], m[5]!, ratio)];
    return [line.endsWith(":") ? { kind: "titre", text: line.slice(0, -1).trim() } : { kind: "libre", text: line }];
  });
}
