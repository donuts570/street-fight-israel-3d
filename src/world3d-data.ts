export type WorldSlot = 'weapon' | 'armor' | 'style';
export type WorldShopItem = {
  id: string; name: string; slot: WorldSlot; icon: string; price: number;
  description: string; attack: number; hp: number; rarity: 'COMMON' | 'RARE' | 'EPIC';
};

export const worldShopCatalog: WorldShopItem[] = [
  { id:'ion-gloves', name:'כפפות יונים', slot:'weapon', icon:'🥊', price:70, description:'+1 נזק להתקפה', attack:1, hp:0, rarity:'COMMON' },
  { id:'pulse-knuckles', name:'אגרופני פולס', slot:'weapon', icon:'⚡', price:115, description:'+2 נזק להתקפה', attack:2, hp:0, rarity:'RARE' },
  { id:'carbon-blades', name:'להבי קרבון', slot:'weapon', icon:'🗡️', price:90, description:'+1 נזק · עיצוב קרבי', attack:1, hp:0, rarity:'COMMON' },
  { id:'arc-gauntlets', name:'כפפות קשת', slot:'weapon', icon:'🌩️', price:145, description:'+2 נזק · פריט נדיר', attack:2, hp:0, rarity:'EPIC' },
  { id:'titan-vest', name:'אפוד טיטניום', slot:'armor', icon:'🦾', price:85, description:'+5 נקודות חיים', attack:0, hp:5, rarity:'COMMON' },
  { id:'nano-armor', name:'שריון ננו', slot:'armor', icon:'🛡️', price:125, description:'+8 נקודות חיים', attack:0, hp:8, rarity:'RARE' },
  { id:'kinetic-coat', name:'מעיל קינטי', slot:'armor', icon:'🧥', price:105, description:'+6 נקודות חיים', attack:0, hp:6, rarity:'RARE' },
  { id:'neon-visor', name:'משקף ניאון', slot:'style', icon:'🕶️', price:45, description:'מראה סייבר זוהר', attack:0, hp:0, rarity:'COMMON' },
  { id:'holo-crown', name:'כתר הולוגרפי', slot:'style', icon:'👑', price:95, description:'הילה הולוגרפית מעל הלוחם', attack:0, hp:0, rarity:'RARE' },
  { id:'plasma-trail', name:'שובל פלזמה', slot:'style', icon:'✨', price:80, description:'אפקט אנרגיה בזמן תנועה', attack:0, hp:0, rarity:'COMMON' },
  { id:'blue-core', name:'ליבת כחול־קרח', slot:'style', icon:'💠', price:110, description:'ליבה זוהרת בסגנון קרח', attack:0, hp:0, rarity:'RARE' },
  { id:'ember-core', name:'ליבת אש', slot:'style', icon:'🔥', price:110, description:'ליבה זוהרת בסגנון אש', attack:0, hp:0, rarity:'RARE' },
  { id:'shock-boots', name:'מגפי שוק', slot:'style', icon:'👟', price:65, description:'עיצוב מגפיים חשמליים', attack:0, hp:0, rarity:'COMMON' },
  { id:'ghost-mask', name:'מסכת פנטום', slot:'style', icon:'🎭', price:130, description:'מסכה נדירה עם ברק סגול', attack:0, hp:0, rarity:'EPIC' },
  { id:'chrome-shoulders', name:'מגיני כתפיים כרום', slot:'style', icon:'⚙️', price:75, description:'שריון כתפיים קוסמטי', attack:0, hp:0, rarity:'COMMON' },
  { id:'solar-aura', name:'הילה סולארית', slot:'style', icon:'☀️', price:150, description:'הילה נדירה בצבע זהב', attack:0, hp:0, rarity:'EPIC' },
  { id:'carbon-helmet', name:'קסדת קרבון', slot:'style', icon:'⛑️', price:85, description:'קסדה שחורה בסגנון עתידני', attack:0, hp:0, rarity:'COMMON' },
  { id:'quantum-shield', name:'מגן קוונטי', slot:'armor', icon:'🔰', price:140, description:'+8 נקודות חיים', attack:0, hp:8, rarity:'EPIC' }
];

export function getWorldShopStock(bucket = Math.floor(Date.now() / 300000)): WorldShopItem[] {
  let seed = (bucket ^ 0x5f3759df) >>> 0;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pool = [...worldShopCatalog];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 10);
}

export function getWorldGearStats(ids: string[]) {
  const items = ids.map(id => worldShopCatalog.find(item => item.id === id)).filter((item): item is WorldShopItem => !!item);
  return {
    attack: Math.min(2, items.reduce((sum, item) => sum + item.attack, 0)),
    hp: Math.min(8, items.reduce((sum, item) => sum + item.hp, 0)),
  };
}
