// Unlock codes and unlock state, copied from the original game.
// Uses the SAME browser storage keys as the original game, so anything a
// player already unlocked there stays unlocked here.
import { characters, type Id } from './fighters';

export const storage = {
  get(key: string): string | null {
    try { return window.localStorage.getItem(key); } catch { return null; }
  },
  set(key: string, value: string) {
    try { window.localStorage.setItem(key, value); } catch { /* storage blocked */ }
  }
};

function readList(key: string): string[] {
  try {
    const parsed = JSON.parse(storage.get(key) || '[]');
    return Array.isArray(parsed) ? parsed.filter(x => typeof x === 'string') : [];
  } catch { return []; }
}

type CodeEffect =
  | { kind: 'flag'; key: string; fighter?: Id; label: string }
  | { kind: 'secret'; fighter: Id; label: string };

/** Every unlock code from the original game. Codes are not case sensitive. */
export const UNLOCK_CODES: Record<string, CodeEffect> = {
  'ATOMSTORM': { kind: 'flag', key: 'street-fight-bibi-unlocked', fighter: 'bibi', label: '☢ ביבי נפתח!' },
  'SKYBREAKER': { kind: 'flag', key: 'street-fight-goku-unlocked', fighter: 'goku', label: '🔥 גוקו הכלב נפתח!' },
  'GREENVAULT': { kind: 'flag', key: 'street-fight-franklin-unlocked', fighter: 'franklinPlus', label: '💚 פרנקלין המשודרג נפתח!' },
  'SON-GOKU-ASCENSION-9K4P-73QX': { kind: 'secret', fighter: 'sonGoku', label: '🔥 סון גוקו נפתח!' },
  'STICKMAN-BOX-20COIN-7Q4M': { kind: 'secret', fighter: 'saiknik', label: '📦 סייקניק נפתח!' },
  'ADMIN-GUY-OMEGA-8V2R-61MX': { kind: 'secret', fighter: 'adminGuy', label: '♾️ ADMIN גיא נפתח!' },
  'GINGER-BROWN-DESTROYER-7K4M-92QX': { kind: 'secret', fighter: 'gingerBrown', label: '💥 מיסטר ג׳ינג׳ר בראון נפתח!' },
  'ADOLF-DIVANU-ATOMIC-8R4X-29QK': { kind: 'secret', fighter: 'adolfDivanu', label: '☢️ אדולף דיוונו נפתח!' },
  'REBECCA-IRON-TANK-6P3M-81QZ': { kind: 'secret', fighter: 'rebeccaUpgraded', label: '☣️ רבקה המשודרגת נפתחה!' },
  'PIZZA-WHITE-ULTIMATE-4X7N-92QK': { kind: 'secret', fighter: 'pizzaWhite', label: '🍕 פיצריות וויט נפתח!' },
  'STREET-PASS-ELITE-5N8Q-42ZR': { kind: 'flag', key: 'street-fight-premium-pass', label: '🎟️ מסלול הפרימיום נפתח!' }
};

/** Try a code. Returns the message to show the player. */
export function redeemCode(raw: string): { ok: boolean; message: string; fighter?: Id } {
  const effect = UNLOCK_CODES[raw.trim().toUpperCase()];
  if (!effect) return { ok: false, message: 'קוד לא נכון. נסה שוב.' };
  if (effect.kind === 'flag') {
    storage.set(effect.key, 'true');
  } else {
    const next = [...new Set([...readList('street-fight-secret-fighters'), effect.fighter])];
    storage.set('street-fight-secret-fighters', JSON.stringify(next));
  }
  if (effect.fighter) setPick(effect.fighter);
  return { ok: true, message: effect.label, fighter: effect.fighter };
}

/** Same unlock rules as the original game's fighter list. */
export function isUnlocked(id: Id): boolean {
  const secrets = readList('street-fight-secret-fighters');
  const blocked = readList('street-fight-blocked-characters');
  if (blocked.includes(id)) return false;
  if (id === 'robot') return storage.get('street-fight-robot-unlocked') === 'true';
  if (id === 'bibi') return storage.get('street-fight-bibi-unlocked') === 'true';
  if (id === 'goku') return storage.get('street-fight-goku-unlocked') === 'true';
  if (id === 'franklinPlus') return storage.get('street-fight-franklin-unlocked') === 'true';
  if (['sonGoku', 'saiknik', 'adminGuy', 'gingerBrown', 'adolfDivanu', 'rebeccaUpgraded', 'pizzaWhite', 'eladAir', 'eitanBurp'].includes(id)) return secrets.includes(id);
  if (id.endsWith('Secret')) return secrets.includes(id);
  return true;
}

export function unlockedFighters() {
  return characters.filter(c => isUnlocked(c.id));
}

const PICK_KEY = 'street-fight-last-character';
export function getPick(): Id {
  const saved = storage.get(PICK_KEY) as Id | null;
  return saved && characters.some(c => c.id === saved) && isUnlocked(saved) ? saved : 'shavuta';
}
export function setPick(id: Id) { storage.set(PICK_KEY, id); }

export function getNickname(): string { return storage.get('street-fight-nickname') || ''; }
export function getUpgrade(id: Id): { hp: number; damage: number } {
  try {
    const all = JSON.parse(storage.get('street-fight-upgrades') || '{}');
    const u = all?.[id];
    return { hp: Number(u?.hp) || 0, damage: Number(u?.damage) || 0 };
  } catch { return { hp: 0, damage: 0 }; }
}
