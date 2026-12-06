import { isUsernameTaken } from "./db";

const USERNAME_RE = /^[A-Za-z][A-Za-z0-9_]{2,19}$/;

const ADJECTIVES = [
  "swift",
  "calm",
  "bright",
  "quiet",
  "bold",
  "kind",
  "lucky",
  "noble",
  "vivid",
  "cozy",
];

const NOUNS = [
  "otter",
  "maple",
  "comet",
  "river",
  "pebble",
  "hawk",
  "cedar",
  "ember",
  "lotus",
  "fox",
];

export function normalizeUsername(input: string): string {
  return input.trim();
}

export function validateUsername(username: string): string | null {
  if (!USERNAME_RE.test(username)) {
    return "Use 3–20 characters, start with a letter, then letters, numbers, or underscore.";
  }
  return null;
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function randomItem<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function randomDigits(min: number, max: number): string {
  const length = min + Math.floor(Math.random() * (max - min + 1));
  let value = "";
  for (let i = 0; i < length; i += 1) {
    value += String(Math.floor(Math.random() * 10));
  }
  return value;
}

export const SEED_ERROR = "Enter a name or nickname that starts with a letter.";

export function sanitizeSeed(input: string): string | null {
  const tokens = input
    .trim()
    .split(/\s+/)
    .map((token) => token.replace(/[^A-Za-z0-9]/g, ""))
    .filter(Boolean);
  if (tokens.length === 0) {
    return null;
  }

  const [first, ...rest] = tokens;
  const seed = `${first}${rest.map((token) => token.charAt(0)).join("")}`.slice(0, 20);
  if (seed.length < 2 || !/^[A-Za-z]/.test(seed)) {
    return null;
  }
  return seed;
}

function withSuffix(seed: string, suffix: string): string {
  if (seed.length + suffix.length <= 20) {
    return `${seed}${suffix}`;
  }
  return `${seed.slice(0, Math.max(1, 20 - suffix.length))}${suffix}`;
}

function withPrefix(prefix: string, seed: string): string {
  if (prefix.length + seed.length <= 20) {
    return `${prefix}${seed}`;
  }
  return `${prefix}${seed.slice(0, Math.max(1, 20 - prefix.length))}`;
}

export async function collectAvailable(count: number, invent: () => string): Promise<string[]> {
  const found: string[] = [];
  const seen = new Set<string>();

  for (let attempt = 0; attempt < count * 20 && found.length < count; attempt += 1) {
    const candidate = invent();
    const key = candidate.toLowerCase();
    if (seen.has(key) || validateUsername(candidate)) {
      continue;
    }
    seen.add(key);
    if (!(await isUsernameTaken(candidate))) {
      found.push(candidate);
    }
  }

  return found;
}

export async function suggestAlternates(base: string): Promise<string[]> {
  const trimmed = base.slice(0, 12);
  return collectAvailable(3, () => {
    const roll = Math.floor(Math.random() * 3);
    if (roll === 0) {
      return `${trimmed}${randomDigits(2, 2)}`;
    }
    if (roll === 1) {
      return `${trimmed}_${randomItem(NOUNS)}`.slice(0, 20);
    }
    return `${trimmed}${randomDigits(3, 3)}`;
  });
}

export async function generateUsernames(rawSeed: string, count = 5): Promise<string[]> {
  const seed = sanitizeSeed(rawSeed);
  if (!seed) {
    throw new Error(SEED_ERROR);
  }

  const found: string[] = [];
  const seen = new Set<string>();

  function tryAdd(candidate: string): void {
    if (found.length >= count) {
      return;
    }
    const value = candidate.slice(0, 20);
    if (validateUsername(value)) {
      return;
    }
    const key = value.toLowerCase();
    if (seen.has(key) || isUsernameTaken(value)) {
      return;
    }
    seen.add(key);
    found.push(value);
  }

  function addOne(invent: () => string): void {
    const before = found.length;
    for (let i = 0; i < 20 && found.length === before && found.length < count; i += 1) {
      tryAdd(invent());
    }
  }

  tryAdd(seed);
  addOne(() => withSuffix(seed, randomDigits(2, 2)));
  addOne(() => withSuffix(seed, randomDigits(3, 3)));
  addOne(() => withSuffix(seed, `_${randomItem(NOUNS)}`));
  addOne(() => withPrefix(randomItem(ADJECTIVES), capitalize(seed)));
  addOne(() => withSuffix(seed, randomDigits(2, 3)));
  addOne(() => withSuffix(seed, `_${randomItem(NOUNS)}`));
  addOne(() => withPrefix(randomItem(ADJECTIVES), `${capitalize(seed)}${randomDigits(2, 2)}`));

  return found;
}
