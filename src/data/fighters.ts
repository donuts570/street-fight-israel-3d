// All fighters from the original Street Fight Israel game (kept exactly).
export type Id = 'shavuta' | 'asif' | 'daniel' | 'decohen' | 'bibi' | 'goku' | 'gokuNormal' | 'sonGoku' | 'saiknik' | 'adminGuy' | 'gingerBrown' | 'adolfDivanu' | 'rebecca' | 'rebeccaUpgraded' | 'pizzaWhite' | 'franklin' | 'franklinPlus' | 'robot' | 'shavutaSecret' | 'asifSecret' | 'danielSecret' | 'decohenSecret' | 'jeffrey' | 'didi' | 'kim' | 'jeffreySecret' | 'didiSecret' | 'kimSecret' | 'eladAir' | 'eitanBurp';
export type Character = {
  id: Id;
  name: string;
  role: string;
  emoji: string;
  hp: number;
  color: string;
  attack: number;
  cost: number;
  desc: string;
  photo?: string;
  upgradeName?: string;
};

export const characters: Character[] = [
  {
    id: 'shavuta',
    upgradeName: 'שבותה 7',
    name: 'שבותה',
    role: 'TANK',
    emoji: '🍋',
    hp: 170,
    color: '#c8f35b',
    attack: 11,
    cost: 100,
    desc: 'לימון חסין ל־2.5 שניות וריפוי של 25% מהחיים',
    photo: '/resources/shavuta-photo.jpg'
  },
  {
    id: 'asif',
    upgradeName: 'אסיף האיכותי המשודרג',
    name: 'אסיף האיכותי',
    role: 'TANK',
    emoji: '🌋',
    hp: 180,
    color: '#ff9d55',
    attack: 11,
    cost: 100,
    desc: '3 רעידות אדמה — נזק כולל מופחת וגם נזק עצמי',
    photo: '/resources/asif-photo.jpg'
  },
  {
    id: 'daniel',
    upgradeName: 'נועם יונה',
    name: 'דניאל יונה',
    role: 'SPEED',
    emoji: '⚡',
    hp: 150,
    color: '#65d9ff',
    attack: 16,
    cost: 75,
    desc: 'כדור מהיר שפוגע מכל מרחק — טעינה קלה יותר',
    photo: '/resources/daniel-photo.png'
  },
  {
    id: 'decohen',
    upgradeName: 'דה קוק אושוויץ',
    name: 'דה כהן',
    role: 'BALANCED',
    emoji: '👍',
    hp: 165,
    color: '#d6a7ff',
    attack: 14,
    cost: 90,
    desc: 'אולטימייט בוהן — 45 נזק',
    photo: '/resources/de-cohen-photo.png'
  },
  {
    id: 'bibi',
    name: 'ביבי',
    role: 'SECRET BOSS',
    emoji: '☢️',
    hp: 9999,
    color: '#ffcf33',
    attack: 999,
    cost: 0,
    desc: 'כוח כמעט בלתי מוגבל. פצצת אטום בלי טעינה!',
    photo: '/resources/bibi-photo.png'
  },
  { id: 'goku', name: 'גוקו הכלב', role: 'SECRET LEGEND', emoji: '🐶', hp: 9000, color: '#4da6ff', attack: 999, cost: 0, desc: 'הדמות המקורית — נשארת כמו שהייתה.', photo: '/resources/goku-photo.png' },
  { id: 'gokuNormal', name: 'גוקו', role: 'BALANCED', emoji: '🔥', hp: 190, color: '#ff9b36', attack: 18, cost: 100, desc: 'לוחם מאוזן. באולטימייט משתנה לצורה חזקה פי 5.', photo: '/resources/goku-normal.png', upgradeName: 'גוקו סופר' },
  { id: 'sonGoku', name: 'סון גוקו', role: 'SECRET LEGEND', emoji: '🔥', hp: 3200, color: '#ff6b32', attack: 360, cost: 100, desc: 'דמות סודית — פי 20 נזק בסיסי מגוקו הרגיל.', photo: '/resources/goku-normal.png' },
  { id: 'saiknik', name: 'סייקניק', role: 'SECRET / GAMBLE', emoji: '📦', hp: 70, color: '#c7c7c7', attack: 7, cost: 100, desc: 'מקלון עם תיבת מזל: 20% למטבע שמוריד את היריב ל־1 HP.', photo: '/resources/saiknik.png' },      { id: 'adminGuy', name: 'ADMIN גיא', role: 'ADMIN SECRET', emoji: '♾️', hp: 999999999, color: '#f5e36d', attack: 500, cost: 0, desc: 'חיים אינסופיים ואולטימייט שמסיים את הקרב במכה אחת בלי טעינה.', photo: '/resources/admin-guy.png' },
  { id: 'gingerBrown', name: "מיסטר ג'ינג'ר בראון המחסל הגדול", role: 'SECRET BOSS', emoji: '💥', hp: 9500, color: '#b8794c', attack: 1100, cost: 100, desc: 'חזק מגוקו הכלב, אך חלש מביבי. מפיל תמונה מתפוצצת מהשמיים.', photo: '/resources/mr-ginger-brown.png' },
  { id: 'adolfDivanu', name: 'אדולף דיוונו', role: 'SECRET ATOMIC', emoji: '☢️', hp: 950, color: '#d7d7d7', attack: 85, cost: 20, desc: 'מתקיף עם סאונד מיוחד. אולטימייט אחרי 20% טעינה: פיצוץ אטומי שמחסל את שני הלוחמים.', photo: '/resources/adolf-divanu.png' },
  { id: 'rebecca', name: 'רבקה', role: 'TANK', emoji: '🛡️', hp: 230, color: '#5bbd62', attack: 14, cost: 100, desc: 'טנק כבד. גז רעיל ירוק באולטימייט מוריד 50% מהחיים הנוכחיים של היריב.', photo: '/resources/rebecca.png' },
  { id: 'rebeccaUpgraded', name: 'רבקה המשודרגת', role: 'SECRET TANK', emoji: '☣️', hp: 2000, color: '#37e36b', attack: 42, cost: 100, desc: 'פתיחה בקוד בלבד. גז רעיל ירוק שמוריד 100% מהחיים הנוכחיים של היריב.', photo: '/resources/rebecca-upgraded.png' },
  { id: 'pizzaWhite', name: 'פיצריות וויט', role: 'SECRET', emoji: '🍕', hp: 1200, color: '#f2d7a1', attack: 12, cost: 100, desc: 'דמות סודית בקוד. אולטימייט מנגן סאונד ויורה תמונה אל היריב.', photo: '/resources/pizza-white.png' },
  { id: 'franklin', upgradeName: 'HOMIE', name: 'פרנקלין', role: 'BALANCED', emoji: '🧢', hp: 170, color: '#55d6a6', attack: 14, cost: 100, desc: 'דאש מהיר ליריב, גונב 70 חיים וחוזר למקום', photo: '/resources/franklin-photo.png' },
  { id: 'franklinPlus', name: 'פרנקלין המשודרג', role: 'SECRET BOSS', emoji: '💚', hp: 8000, color: '#31e58c', attack: 999, cost: 0, desc: '8000 חיים — גונב 900 חיים באולטימייט!', photo: '/resources/franklin-photo.png' },
  { id: 'robot', name: 'הרובוט הסודי', role: 'ULTIMATE BOSS', emoji: '🤖', hp: 835, color: '#9eb7c8', attack: 66, cost: 100, desc: '835 חיים ו־66 נזק — טיל אולטימייט של 120 נזק!', photo: '/resources/robot-fighter.png' },
  { id: 'shavutaSecret', name: 'שבותה הסודית', role: 'PIRATE SECRET', emoji: '🍋', hp: 510, color: '#d9ff58', attack: 33, cost: 100, desc: 'גרסה סודית — פי 3 חיים ונזק. אולטימייט בטעינה.', photo: '/resources/shavuta-photo.jpg' },
  { id: 'asifSecret', name: 'אסיף הסודי', role: 'PIRATE SECRET', emoji: '🌋', hp: 540, color: '#ffad70', attack: 33, cost: 100, desc: 'גרסה סודית — פי 3 חיים ונזק. אולטימייט בטעינה.', photo: '/resources/asif-photo.jpg' },
  { id: 'danielSecret', name: 'דניאל הסודי', role: 'PIRATE SECRET', emoji: '⚡', hp: 450, color: '#80e4ff', attack: 48, cost: 100, desc: 'גרסה סודית — פי 3 חיים ונזק. אולטימייט בטעינה.', photo: '/resources/daniel-photo.png' },
  { id: 'decohenSecret', name: 'דה כהן הסודי', role: 'PIRATE SECRET', emoji: '👍', hp: 495, color: '#e0bdff', attack: 42, cost: 100, desc: 'גרסה סודית — פי 3 חיים ונזק. אולטימייט בטעינה.', photo: '/resources/de-cohen-photo.png' },
  { id: 'jeffrey', upgradeName: 'גפרי האי', name: 'גפרי', role: 'BALANCED', emoji: '🌌', hp: 160, color: '#d5a8ff', attack: 14, cost: 100, desc: 'למשך 5 שניות הרקע משתנה וכל מכה גורמת נזק כפול.', photo: '/resources/jeffrey-tager.png' },
  { id: 'didi', upgradeName: 'שון', name: 'דידי', role: 'RANGED', emoji: '🔫', hp: 160, color: '#a8d8ff', attack: 12, cost: 100, desc: 'יורה ברובה במקום אגרופים ובעיטות. האולטימייט משדרג קליעים ל־5 שניות ולנזק כפול.', photo: '/resources/didi.png' },
  { id: 'kim', upgradeName: 'קים מאסטר הגון', name: 'קים', role: 'TANK', emoji: '🚜', hp: 180, color: '#ff9b79', attack: 11, cost: 100, desc: 'טנק חוצה את הזירה ופוגע רק ביריב ב־70 נזק.', photo: '/resources/kim.png' },
  { id: 'jeffreySecret', name: 'גפרי הסודי', role: 'PIRATE SECRET', emoji: '🌌', hp: 480, color: '#e2baff', attack: 42, cost: 100, desc: 'גרסה סודית — פי 3 חיים ונזק.', photo: '/resources/jeffrey-tager.png' },
  { id: 'didiSecret', name: 'דידי הסודי', role: 'PIRATE SECRET', emoji: '🔫', hp: 480, color: '#b7e6ff', attack: 36, cost: 100, desc: 'גרסה סודית — פי 3 חיים ונזק. רובה וקליעים משודרגים.', photo: '/resources/didi.png' },
  { id: 'kimSecret', name: 'קים הסודית', role: 'PIRATE SECRET', emoji: '🚜', hp: 540, color: '#ffb19a', attack: 33, cost: 100, desc: 'גרסה סודית — פי 3 חיים ונזק.', photo: '/resources/kim.png' },
  { id: 'eladAir', name: 'אלעד קשף האוויר האחרון', role: 'SECRET', emoji: '🌪️', hp: 600, color: '#8bdcff', attack: 35, cost: 100, desc: 'שתי פאזות: 600 ואז 1,100 חיים. אולטימייט: הסתערות אווירית מהירה — 350/375 נזק.', photo: 'https://app-c8q5qt.v2.appdeploy.ai/resources/elad-air.png' },
  { id: 'eitanBurp', name: 'אל איתן כופרי אופרי', role: 'SECRET', emoji: '💨', hp: 1500, color: '#b8e986', attack: 35, cost: 50, desc: 'אולטימייט ב־50% טעינה: יורק אפקט גיהוק וגורם 200 נזק.', photo: 'https://app-c8q5qt.v2.appdeploy.ai/resources/eitan-kufri-ofri.png' }
];

export const spritePaths: Partial<Record<Id, string>> = {
  shavuta: '/resources/shavuta-photo.jpg',
  asif: '/resources/asif-photo.jpg',
  daniel: '/resources/daniel-photo.png',
  decohen: '/resources/de-cohen-photo.png',
  bibi: '/resources/bibi-photo.png',
  goku: '/resources/goku-photo.png',
  gokuNormal: '/resources/goku-normal.png', sonGoku: '/resources/goku-normal.png', saiknik: '/resources/saiknik.png', adminGuy: '/resources/admin-guy.png', gingerBrown: '/resources/mr-ginger-brown.png', adolfDivanu: '/resources/adolf-divanu.png', rebecca: '/resources/rebecca.png', rebeccaUpgraded: '/resources/rebecca-upgraded.png', pizzaWhite: '/resources/pizza-white.png',
  franklin: '/resources/franklin-photo.png',
  franklinPlus: '/resources/franklin-photo.png',
  robot: '/resources/robot-fighter.png',
  shavutaSecret: '/resources/shavuta-photo.jpg', asifSecret: '/resources/asif-photo.jpg',
  danielSecret: '/resources/daniel-photo.png', decohenSecret: '/resources/de-cohen-photo.png',
  jeffrey: '/resources/jeffrey-tager.png', jeffreySecret: '/resources/jeffrey-tager.png',
  didi: '/resources/didi.png', didiSecret: '/resources/didi.png',
  kim: '/resources/kim.png', kimSecret: '/resources/kim.png',
  eladAir: 'https://app-c8q5qt.v2.appdeploy.ai/resources/elad-air.png',
  eitanBurp: 'https://app-c8q5qt.v2.appdeploy.ai/resources/eitan-kufri-ofri.png'
};
