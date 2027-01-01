import { db, json, error, isAdminKey } from './cloudflare-db';

type Id = 'shavuta' | 'asif' | 'daniel' | 'decohen' | 'bibi' | 'goku' | 'gokuNormal' | 'sonGoku' | 'saiknik' | 'adminGuy' | 'gingerBrown' | 'adolfDivanu' | 'rebecca' | 'rebeccaUpgraded' | 'pizzaWhite' | 'franklin' | 'franklinPlus' | 'robot' | 'shavutaSecret' | 'asifSecret' | 'danielSecret' | 'decohenSecret' | 'jeffrey' | 'didi' | 'kim' | 'jeffreySecret' | 'didiSecret' | 'kimSecret' | 'eladAir' | 'eitanBurp';
type UltType = 'lemon' | 'quakes' | 'ball' | 'toe' | 'nuke' | 'kamehameha' | 'franklin' | 'franklinPlus' | 'rocket' | 'jeffrey' | 'didi' | 'kim' | 'gokuTransform' | 'sonGokuTransform' | 'saiknikBox' | 'adminSpin' | 'gingerBomb' | 'decohenTransform' | 'adolfAtomic' | 'rebeccaGas' | 'pizzaWhite' | 'eladAir' | 'eitanBurp';
type Player = {
  id: Id; name: string; nickname?: string; hp: number; maxHp: number; charge: number;
  attack?: number; hpLevel?: number; damageLevel?: number; color: string; guarding?: boolean;
  dodgeUntil?: number; lemonUntil?: number; x?: number; z?: number; facing?: number; pose?: string;
  jumpUntil?: number; jumpStartedAt?: number; attackUntil?: number; attackType?: string;
  ultType?: UltType; ultUntil?: number; ultStartedAt?: number; ultStartX?: number; ultTargetX?: number; phase?: number; worldGear?: string[];
};
type Room = { id: string; status: 'waiting' | 'fighting' | 'finished'; players: Player[]; log: string[]; winner?: string; updatedAt: number; mode?: 'bot' | 'boss' | 'friend' | 'story' | 'worldBot'; storyEpisode?: number; botSpecial?: boolean; rewardXp?: number; rewardCredits?: number; botNextAt?: number; arena3d?: boolean; botDifficulty?: 'easy' | 'normal' | 'hard' };

const TABLE = 'fight_rooms';
// Player profiles use the same JSON-backed table already used by rooms.
// UUID profile IDs cannot collide with 4-6 character room codes.
type StoredPlayer = { id: string; nickname: string; recoveryHash: string; profile: Record<string, unknown>; updatedAt: number };
async function hashRecoveryKey(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('');
}
function validProfileId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value);
}
function validRecoveryKey(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 24 && value.length <= 128;
}
function validProfileData(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  try { return JSON.stringify(value).length <= 30000; } catch { return false; }
}
async function readPlayer(id: string): Promise<StoredPlayer | null> {
  const [player] = await db.get<StoredPlayer>(TABLE, [id]);
  return player ?? null;
}
async function verifyPlayer(id: string, recoveryKey: string): Promise<StoredPlayer | null> {
  const player = await readPlayer(id);
  if (!player?.recoveryHash) return null;
  const supplied = await hashRecoveryKey(recoveryKey);
  if (supplied.length !== player.recoveryHash.length) return null;
  let diff = 0;
  for (let i = 0; i < supplied.length; i++) diff |= supplied.charCodeAt(i) ^ player.recoveryHash.charCodeAt(i);
  return diff === 0 ? player : null;
}
const specs: Record<Id, { name: string; hp: number; color: string; attack: number; cost: number; speed: number; range: number }> = {
  shavuta: { name: 'שבותה', hp: 170, color: '#c8f35b', attack: 11, cost: 100, speed: 0.05, range: 0.19 },
  asif: { name: 'אסיף האיכותי', hp: 180, color: '#ff9d55', attack: 11, cost: 100, speed: 0.05, range: 0.20 },
  daniel: { name: 'דניאל יונה', hp: 150, color: '#65d9ff', attack: 16, cost: 75, speed: 0.07, range: 0.24 },
  decohen: { name: 'דה כהן', hp: 165, color: '#d6a7ff', attack: 14, cost: 90, speed: 0.06, range: 0.22 },
  bibi: { name: 'ביבי', hp: 9999, color: '#ffcf33', attack: 1200, cost: 0, speed: 0.08, range: 0.30 },
  goku: { name: 'גוקו הכלב', hp: 9000, color: '#4da6ff', attack: 999, cost: 0, speed: 0.08, range: 0.30 },
  gokuNormal: { name: 'גוקו', hp: 190, color: '#ff9b36', attack: 18, cost: 100, speed: 0.06, range: 0.24 },
  sonGoku: { name: 'סון גוקו', hp: 3200, color: '#ff6b32', attack: 360, cost: 100, speed: 0.08, range: 0.30 },
  saiknik: { name: 'סייקניק', hp: 70, color: '#c7c7c7', attack: 7, cost: 100, speed: 0.055, range: 0.18 },
  adminGuy: { name: 'ADMIN גיא', hp: 999999999, color: '#f5e36d', attack: 500, cost: 0, speed: 0.08, range: 0.30 },
  gingerBrown: { name: "מיסטר ג'ינג'ר בראון המחסל הגדול", hp: 9500, color: '#b8794c', attack: 1100, cost: 100, speed: 0.08, range: 0.30 },
  adolfDivanu: { name: 'אדולף דיוונו', hp: 950, color: '#d7d7d7', attack: 85, cost: 20, speed: 0.06, range: 0.24 },
  rebecca: { name: 'רבקה', hp: 230, color: '#5bbd62', attack: 14, cost: 100, speed: 0.045, range: 0.19 },
  rebeccaUpgraded: { name: 'רבקה המשודרגת', hp: 2000, color: '#37e36b', attack: 42, cost: 100, speed: 0.05, range: 0.22 },
  pizzaWhite: { name: 'פיצריות וויט', hp: 1200, color: '#f2d7a1', attack: 12, cost: 100, speed: 0.055, range: 0.21 },
  franklin: { name: 'פרנקלין', hp: 170, color: '#55d6a6', attack: 14, cost: 100, speed: 0.06, range: 0.22 },
  franklinPlus: { name: 'פרנקלין המשודרג', hp: 8000, color: '#31e58c', attack: 999, cost: 0, speed: 0.08, range: 0.30 },
  robot: { name: 'הרובוט הסודי', hp: 835, color: '#9eb7c8', attack: 66, cost: 100, speed: 0.035, range: 0.24 },
  shavutaSecret: { name: 'שבותה הסודית', hp: 510, color: '#d9ff58', attack: 33, cost: 100, speed: 0.05, range: 0.19 },
  asifSecret: { name: 'אסיף הסודי', hp: 540, color: '#ffad70', attack: 33, cost: 100, speed: 0.05, range: 0.20 },
  danielSecret: { name: 'דניאל הסודי', hp: 450, color: '#80e4ff', attack: 48, cost: 100, speed: 0.07, range: 0.24 },
  decohenSecret: { name: 'דה כהן הסודי', hp: 495, color: '#e0bdff', attack: 42, cost: 100, speed: 0.06, range: 0.22 },
  jeffrey: { name: 'גפרי', hp: 160, color: '#d5a8ff', attack: 14, cost: 100, speed: 0.055, range: 0.22 },
  didi: { name: 'דידי', hp: 160, color: '#a8d8ff', attack: 12, cost: 100, speed: 0.055, range: 1 },
  kim: { name: 'קים', hp: 180, color: '#ff9b79', attack: 11, cost: 100, speed: 0.045, range: 0.20 },
  jeffreySecret: { name: 'גפרי הסודי', hp: 480, color: '#e2baff', attack: 42, cost: 100, speed: 0.055, range: 0.22 },
  didiSecret: { name: 'דידי הסודי', hp: 480, color: '#b7e6ff', attack: 36, cost: 100, speed: 0.055, range: 1 },
  kimSecret: { name: 'קים הסודית', hp: 540, color: '#ffb19a', attack: 33, cost: 100, speed: 0.045, range: 0.20 }
,  eladAir: { name: 'אלעד קשף האוויר האחרון', hp: 600, color: '#8bdcff', attack: 35, cost: 100, speed: 0.07, range: 0.24 },
  eitanBurp: { name: 'אל איתן כופרי אופרי', hp: 1500, color: '#b8e986', attack: 35, cost: 50, speed: 0.055, range: 0.22 }
};
const worldGearBonuses: Record<string, { attack: number; hp: number }> = { 'ion-gloves':{attack:1,hp:0}, 'pulse-knuckles':{attack:2,hp:0}, 'carbon-blades':{attack:1,hp:0}, 'arc-gauntlets':{attack:2,hp:0}, 'titan-vest':{attack:0,hp:5}, 'nano-armor':{attack:0,hp:8}, 'kinetic-coat':{attack:0,hp:6}, 'quantum-shield':{attack:0,hp:8}, 'neon-visor':{attack:0,hp:0}, 'holo-crown':{attack:0,hp:0}, 'plasma-trail':{attack:0,hp:0}, 'blue-core':{attack:0,hp:0}, 'ember-core':{attack:0,hp:0}, 'shock-boots':{attack:0,hp:0}, 'ghost-mask':{attack:0,hp:0}, 'chrome-shoulders':{attack:0,hp:0}, 'solar-aura':{attack:0,hp:0}, 'carbon-helmet':{attack:0,hp:0} };
function makePlayer(id: Id, nickname: string, index: number, upgrades: { hpLevel?: number; damageLevel?: number; worldGear?: string[] } = {}): Player {
  const spec = specs[id]; const upgradeable = ['shavuta','asif','daniel','decohen','franklin','jeffrey','didi','kim','gokuNormal'].includes(id);
  const hpLevel = upgradeable ? Math.max(0, Math.min(5, Math.floor(Number(upgrades.hpLevel) || 0))) : 0;
  const damageLevel = upgradeable ? Math.max(0, Math.min(5, Math.floor(Number(upgrades.damageLevel) || 0))) : 0;
  const worldGear = [...new Set((Array.isArray(upgrades.worldGear) ? upgrades.worldGear : []).filter(item => typeof item === 'string' && Object.prototype.hasOwnProperty.call(worldGearBonuses,item)))].slice(0,3);
  const gearAttack = Math.min(2, worldGear.reduce((sum,item)=>sum+(worldGearBonuses[item]?.attack||0),0));
  const gearHp = Math.min(8, worldGear.reduce((sum,item)=>sum+(worldGearBonuses[item]?.hp||0),0));
  const maxHp = spec.hp + hpLevel * 2 + gearHp;
  return { id, name: (nickname || spec.name).slice(0,20), nickname, hp:maxHp, maxHp, charge:0, attack:spec.attack+damageLevel+gearAttack, hpLevel, damageLevel, color:spec.color, worldGear, x:index===0?0.28:0.72, z:index===0?0.72:0.28, facing:index===0?1:-1, pose:'idle', ...(id==='eladAir'?{phase:1}:{}) };
}
function validId(id: unknown): id is Id { return ['shavuta','asif','daniel','decohen','bibi','goku','gokuNormal','sonGoku','saiknik','adminGuy','gingerBrown','adolfDivanu','rebecca','rebeccaUpgraded','pizzaWhite','franklin','franklinPlus','robot','shavutaSecret','asifSecret','danielSecret','decohenSecret','jeffrey','didi','kim','jeffreySecret','didiSecret','kimSecret','eladAir','eitanBurp'].includes(String(id)); }
const specialArenaFighters = new Set<Id>(['bibi','goku','sonGoku','saiknik','adminGuy','gingerBrown','adolfDivanu','rebeccaUpgraded','pizzaWhite','franklinPlus','robot','shavutaSecret','asifSecret','danielSecret','decohenSecret','jeffreySecret','didiSecret','kimSecret','eladAir','eitanBurp']);
function isSpecialArenaFighter(id: Id): boolean { return specialArenaFighters.has(id); }
function makeCode(){ return Math.random().toString(36).slice(2,8).toUpperCase(); }
async function readRoom(id:string):Promise<Room|null>{ if(!/^[A-Z0-9]{4,6}$/.test(id))return null; const [room]=await db.get<Room>(TABLE,[id],{consistent:true}); return room; }
async function saveRoom(room:Room):Promise<boolean>{ const expectedUpdatedAt=room.updatedAt; room.updatedAt=Math.max(Date.now(),expectedUpdatedAt+1); const [updated]=await db.tx.update(TABLE,[{id:room.id,record:room as unknown as Record<string,unknown>,if:{updatedAt:expectedUpdatedAt}}],{patch:true}); if(!updated)return false; return true; }
function say(room:Room,message:string){ room.log=[...room.log,message].slice(-18); }
function immune(player:Player){ return (!!player.lemonUntil&&player.lemonUntil>Date.now()) || (!!player.dodgeUntil&&player.dodgeUntil>Date.now()); }
function hit(player:Player,amount:number){ if(player.id==='adminGuy'||immune(player))return 0; let damage=amount; if(player.guarding){damage=Math.ceil(damage*0.45);player.guarding=false;} player.hp=Math.max(0,player.hp-damage); if(player.id==='eladAir'&&(player.phase||1)===1&&player.hp<=0){player.phase=2;player.maxHp=1100;player.hp=1100;} return damage; }
function finish(room:Room,current:Player,rival:Player){ if(rival.hp<=0||current.hp<=0){ room.status='finished'; room.winner=rival.hp<=0&&current.hp<=0?'תיקו':rival.hp<=0?current.name:rival.name; if(room.mode==='bot'&&room.winner===room.players[0]?.name)room.rewardXp=room.botSpecial?50:25; if(room.mode==='boss'&&room.winner===room.players[0]?.name)room.rewardXp=50; if(room.mode==='worldBot'&&room.winner===room.players[0]?.name)room.rewardCredits=room.botDifficulty==='easy'?45:room.botDifficulty==='hard'?90:65; say(room,'🏆 '+room.winner+' ניצח!'); } }

export const gameRoutes = {
 'POST /api/rooms':[async({body}:any)=>{ const data=(body||{}) as {character?:Id;nickname?:string;hpLevel?:number;damageLevel?:number;worldGear?:string[];arena3d?:boolean}; if(!validId(data.character))return error('Choose a fighter.',400); for(let attempt=0;attempt<4;attempt++){const id=makeCode();const player=makePlayer(data.character,data.nickname||'שחקן 1',0,{...data,worldGear:data.worldGear});if(data.arena3d){player.x=0.5;player.z=0.76;}const room:Room={id,status:'waiting',arena3d:data.arena3d===true,players:[player],log:['החדר נוצר. מחכים ליריב...'],updatedAt:Date.now()};const [created]=await db.tx.add(TABLE,[room as unknown as Record<string,unknown>]);if(created)return json({room});}return error('Could not create room. Try again.',503);}],
 'POST /api/rooms/join':[async({body}:any)=>{const data=(body||{}) as {room_id?:string;character?:Id;nickname?:string;hpLevel?:number;damageLevel?:number;worldGear?:string[];arena3d?:boolean};const id=String(data.room_id||'').toUpperCase();if(!/^[A-Z0-9]{4,6}$/.test(id)||!validId(data.character))return error('Enter a valid code and fighter.',400);const room=await readRoom(id);if(!room)return error('Room not found. Check the code.',404);if(room.status!=='waiting'||room.players.length!==1)return error('החדר הזה כבר מלא או שהקרב כבר התחיל. בקש מהמארח ליצור חדר חדש ולשלוח קוד חדש.',409);const joining=makePlayer(data.character,data.nickname||'שחקן 2',1,{...data,worldGear:data.worldGear});room.arena3d=room.arena3d===true||data.arena3d===true;if(room.arena3d){joining.x=0.5;joining.z=0.24;}room.players.push(joining);room.status='fighting';say(room,'היריב הצטרף! הקרב מתחיל עכשיו.');if(!(await saveRoom(room))){const latest=await readRoom(id);if(latest&&(latest.status!=='waiting'||latest.players.length!==1))return error('החדר התמלא בדיוק עכשיו על ידי שחקן אחר. בקש מהמארח ליצור חדר חדש ולשלוח קוד חדש.',409);return error('החדר התעדכן בזמן שניסית להצטרף. נסה שוב עם אותו קוד.',409);}return json({room});}],
 'POST /api/rooms/3d-bot':[async({body}:any)=>{const data=(body||{}) as {character?:Id;nickname?:string;hpLevel?:number;damageLevel?:number;worldGear?:string[];opponent?:Id;difficulty?:'easy'|'normal'|'hard'};if(!validId(data.character)||!validId(data.opponent))return error('Choose two valid fighters.',400);if(isSpecialArenaFighter(data.character)&&!isSpecialArenaFighter(data.opponent))return error('דמות סודית יכולה להילחם רק נגד דמות סודית או מיוחדת.',403);const opponent=data.opponent;const difficulty=['easy','normal','hard'].includes(String(data.difficulty))?data.difficulty as 'easy'|'normal'|'hard':'normal';const human=makePlayer(data.character,data.nickname||'Player',0,{...data,worldGear:data.worldGear});const bot=makePlayer(opponent,'יריב · '+specs[opponent].name,1);human.x=0.5;human.z=0.76;bot.x=0.5;bot.z=0.24;const room:Room={id:makeCode(),status:'fighting',mode:'worldBot',arena3d:true,botDifficulty:difficulty,players:[human,bot],log:['⚔️ '+human.name+' נגד '+specs[opponent].name+' — הקרב מתחיל!'],updatedAt:Date.now(),botNextAt:Date.now()+(difficulty==='easy'?1300:difficulty==='hard'?650:900)};const hpScale=difficulty==='easy'?0.88:difficulty==='hard'?1.08:1;bot.hp=Math.max(1,Math.round(bot.hp*hpScale));bot.maxHp=bot.hp;const [created]=await db.tx.add(TABLE,[room as unknown as Record<string,unknown>]);if(created)return json({room});return error('לא הצלחנו ליצור קרב 3D.',503);}],
 'POST /api/rooms/story':[async({body}:any)=>{const data=(body||{}) as {character?:Id;nickname?:string;hpLevel?:number;damageLevel?:number;worldGear?:string[];episode?:number};if(!['shavuta','daniel','asif'].includes(String(data.character)))return error('בחר אחד משלושת חברי המשימה.',400);const episode=Math.max(1,Math.min(10,Math.floor(Number(data.episode)||1)));const room:Room={id:makeCode(),status:'fighting',mode:'story',storyEpisode:episode,players:[makePlayer(data.character!,data.nickname||'חבר צוות',0,data),makePlayer('robot','היצור הקוסמי',1)],log:['☀️ היצור הקוסמי מתקרב! הגן על הצוות.'],updatedAt:Date.now(),botNextAt:Date.now()+1500};const creature=room.players[1];creature.hp=75+(episode-1)*24;creature.maxHp=creature.hp;creature.attack=4+Math.floor((episode-1)*0.9);creature.color='#a98cff';(room.players[0] as any).storySuit=true;(creature as any).cosmicCreature=true;const [created]=await db.tx.add(TABLE,[room as unknown as Record<string,unknown>]);if(created)return json({room});return error('לא הצלחנו להתחיל את הפרק. נסה שוב.',503);}],
 'POST /api/rooms/bot':[async({body}:any)=>{const data=(body||{}) as {character?:Id;nickname?:string;hpLevel?:number;damageLevel?:number;worldGear?:string[]};if(!validId(data.character))return error('Choose a fighter.',400);const botChoices:Id[]=['shavuta','asif','daniel','decohen','franklin'];const botId=botChoices[Math.floor(Math.random()*botChoices.length)];const botSpecial=Math.random()<0.04;const room:Room={id:makeCode(),status:'fighting',mode:'bot',botSpecial,players:[makePlayer(data.character,data.nickname||'שחקן 1',0,data),makePlayer(botId,botSpecial?'בוט מיוחד':'בוט',1)],log:[botSpecial?'⚠️ הופיע בוט מיוחד! יש לו כוח סודי — נצח כדי לקבל 50 XP!':'🤖 הבוט נכנס לזירה! נצח כדי לקבל 25 XP.'],updatedAt:Date.now(),botNextAt:Date.now()+700};const [created]=await db.tx.add(TABLE,[room as unknown as Record<string,unknown>]);if(created)return json({room});return error('Could not create bot match. Try again.',503);}],
 'POST /api/rooms/boss':[async({body}:any)=>{const data=(body||{}) as {character?:Id;nickname?:string;hpLevel?:number;damageLevel?:number;worldGear?:string[]};if(!validId(data.character)||data.character==='robot')return error('Choose your own fighter first.',400);const room:Room={id:makeCode(),status:'fighting',mode:'boss',players:[makePlayer(data.character,data.nickname||'שחקן 1',0,data),makePlayer('robot','הרובוט הסודי',1)],log:['☠️ הרובוט הסודי נכנס לזירה! 835 HP, 66 נזק וטיל של 120 נזק.'],updatedAt:Date.now(),botNextAt:Date.now()+1500};const [created]=await db.tx.add(TABLE,[room as unknown as Record<string,unknown>]);if(created)return json({room});return error('Could not create boss match. Try again.',503);}],
 'GET /api/rooms/:id':[async({params}:any)=>{const room=await readRoom(String(params.id||'').toUpperCase());if(!room)return error('Room not found.',404);return json({room});}],
 'POST /api/rooms/action':[async({body}:any)=>{const data=(body||{}) as {room_id?:string;player_index?:number;action?:string;x?:number;z?:number;facing?:number;pose?:string};const room=await readRoom(String(data.room_id||'').toUpperCase());if(!room)return error('Room not found.',404);const index=data.player_index;if((index!==0&&index!==1)||!room.players[index])return error('Invalid player.',400);if(data.action==='reset'){if(room.status!=='finished')return error('Match is still active.',409);room.players=room.players.map((player,playerIndex)=>{const restored=makePlayer(player.id,player.nickname||(playerIndex===0?'שחקן 1':'שחקן 2'),playerIndex,{hpLevel:player.hpLevel,damageLevel:player.damageLevel,worldGear:player.worldGear});if(room.arena3d){restored.x=0.5;restored.z=playerIndex===0?0.76:0.24;}return restored;});room.status='fighting';room.winner=undefined;room.log=['קרב חוזר!'];if(room.mode==='bot')room.botNextAt=Date.now()+700;if(room.mode==='worldBot')room.botNextAt=Date.now()+(room.botDifficulty==='easy'?1300:room.botDifficulty==='hard'?650:900);if(!(await saveRoom(room)))return error('ROOM_CONFLICT',409);return json({room});}if(room.status!=='fighting'||room.players.length!==2||room.winner)return error('Match is not active.',409);const current=room.players[index];const rival=room.players[1-index];const spec=specs[current.id];const baseId=current.id.endsWith('Secret')?current.id.slice(0,-6):current.id;const attackPower=current.attack??spec.attack;
 if(data.action==='bot_tick'){} else if(data.action==='move'){if(typeof data.x==='number'&&Number.isFinite(data.x))current.x=Math.max(room.arena3d?0.08:0.04,Math.min(room.arena3d?0.92:0.96,data.x));if(room.arena3d&&typeof data.z==='number'&&Number.isFinite(data.z))current.z=Math.max(0.08,Math.min(0.92,data.z));if(data.facing===1||data.facing===-1)current.facing=data.facing;current.pose=data.pose==='idle'?'idle':'walk';}
 else if(data.action==='dodge'){if(baseId!=='didi')return error('ההתחמקות זמינה רק לדידי.',409);const now=Date.now();if(current.dodgeUntil&&current.dodgeUntil>now)return error('ההתחמקות עדיין בטעינה.',409);const direction=current.facing||(index===0?1:-1);current.x=Math.max(0.04,Math.min(0.96,(current.x??(index===0?0.28:0.72))-direction*0.13));current.dodgeUntil=now+420;current.pose='dodge';say(room,'💨 '+current.name+' התחמק במהירות!');}
 else if(data.action==='jump'){current.jumpStartedAt=Date.now();current.jumpUntil=current.jumpStartedAt+650;current.charge=Math.min(100,current.charge+2);current.pose='jump';say(room,current.name+' קפץ!');}
 else if(data.action==='guard'){current.guarding=true;current.pose='guard';say(room,current.name+' מתגונן 🛡️');}
 else if(data.action==='attack'||data.action==='kick'||data.action==='shoot'){if(immune(current))return error('אתה לימון חסין כרגע!',409);if(baseId==='didi'&&data.action!=='shoot')return error('דידי משתמש ברובה בלבד.',409);if(baseId!=='didi'&&data.action==='shoot')return error('הדמות הזאת לא משתמשת ברובה.',409);current.attackUntil=Date.now()+380;current.attackType=data.action;const dx=(current.x??(index===0?0.28:0.72))-(rival.x??(index===0?0.72:0.28));const dz=room.arena3d?((current.z??(index===0?0.72:0.28))-(rival.z??(index===0?0.28:0.72))):0;const distance=Math.hypot(dx,dz);const allowedRange=room.arena3d?Math.min(spec.range,data.action==='kick'?0.15:0.115):spec.range;if(data.action!=='shoot'&&distance>allowedRange){current.pose='attack';say(room,current.name+(data.action==='kick'?' בעט באוויר! תתקרב ליריב.':' החטיא — צריך להתקרב!'));}else{const boosted=((baseId==='jeffrey'||baseId==='didi')&&!!current.ultUntil&&current.ultUntil>Date.now())||((baseId==='gokuNormal'||baseId==='sonGoku')&&(current.ultType==='gokuTransform'||current.ultType==='sonGokuTransform')&&!!current.ultUntil&&current.ultUntil>Date.now());const multiplier=data.action==='kick'?1.35:boosted?(baseId==='gokuNormal'||baseId==='sonGoku'?5:2):1;const dealt=hit(rival,Math.round(attackPower*multiplier));current.charge=Math.min(100,current.charge+(current.id==='daniel'?17:12));current.pose='attack';say(room,data.action==='shoot'?'🔫 '+current.name+' ירה ופגע ב־'+dealt+' נזק!':current.name+(data.action==='kick'?' בעט וגרם ':' נתן אגרוף וגרם ')+dealt+' נזק.');}finish(room,current,rival);}
 else if(data.action==='ultimate'){if(baseId!=='bibi'&&baseId!=='goku'&&current.id!=='franklinPlus'&&baseId!=='adminGuy'&&current.charge<spec.cost)return error('האולטימייט עדיין לא נטען.',409);if(immune(current))return error('אי אפשר להשתמש באולטימייט במצב לימון.',409);if(baseId!=='bibi'&&baseId!=='goku'&&current.id!=='franklinPlus'&&baseId!=='adminGuy')current.charge=0;
 if(baseId==='bibi'){const dealt=hit(rival,1000);current.ultType='nuke';current.ultUntil=Date.now()+3800;current.pose='nuke';say(room,'☢ ביבי שיגר פצצת אטום מהשמיים! פגיעה של '+dealt+' נזק — בלי טעינה!');finish(room,current,rival);}
 else if(baseId==='goku'){const dealt=hit(rival,1000);current.ultType='kamehameha';current.ultUntil=Date.now()+2600;current.pose='kamehameha';say(room,'🔥 גוקו שיגר קמהאמהה ענקי! '+dealt+' נזק — בלי טעינה!');finish(room,current,rival);}
 else if(baseId==='gokuNormal'||baseId==='sonGoku'){current.ultType=baseId==='sonGoku'?'sonGokuTransform':'gokuTransform';current.ultStartedAt=Date.now();current.ultUntil=current.ultStartedAt+5000;current.pose='transform';say(room,'🔥 '+current.name+' השתנה לצורה חדשה! הנזק שלו כפול פי 5 למשך 5 שניות.');}
 else if(baseId==='saiknik'){current.ultType='saiknikBox';current.ultStartedAt=Date.now();current.ultUntil=current.ultStartedAt+1800;current.pose='box';if(Math.random()<0.20){if(rival.id!=='adminGuy')rival.hp=1;say(room,rival.id==='adminGuy'?'📦 יצא מטבע, אבל אפילו הוא לא יכול לשבור את ה־ADMIN!':'📦 סייקניק פתח תיבה וצעק: פליז קייסנט! יצא מטבע — היריב נשאר עם 1 HP!');}else{current.hp=1;say(room,'📦 סייקניק פתח תיבה וצעק: פליז קייסנט! לא יצא כלום. יאפס תמצא חיים');}finish(room,current,rival);}
 else if(baseId==='adminGuy'){current.ultType='adminSpin';current.ultStartedAt=Date.now();current.ultUntil=current.ultStartedAt+2200;current.pose='spin';if(rival.id!=='adminGuy')rival.hp=0;say(room,rival.id==='adminGuy'?'♾️ ADMIN גיא הסתובב — אבל ADMIN אחר לא נופל!':'♾️ ADMIN גיא הסתובב — מכה אחת וסיים את הקרב!');finish(room,current,rival);}
 else if(baseId==='rebecca'||current.id==='rebeccaUpgraded'){const upgraded=current.id==='rebeccaUpgraded';const before=rival.hp;if(upgraded)rival.hp=0;else rival.hp=Math.max(0,rival.hp-Math.ceil(rival.hp*0.5));const dealt=before-rival.hp;current.ultType='rebeccaGas';current.ultStartedAt=Date.now();current.ultUntil=current.ultStartedAt+2200;current.pose='toxic-gas';say(room,upgraded?'☣️ רבקה המשודרגת שחררה ענן גז רעיל — היריב איבד את כל החיים שנותרו!':'☣️ רבקה שחררה גז רעיל — '+dealt+' נזק, חצי מהחיים הנוכחיים של היריב!');finish(room,current,rival);}
 else if(baseId==='pizzaWhite'){const dealt=hit(rival,150);current.ultType='pizzaWhite';current.ultStartedAt=Date.now();current.ultUntil=current.ultStartedAt+1500;current.pose='pizza-shot';say(room,'🍕 פיצריות וויט ניגן וירה תמונה אל היריב — '+dealt+' נזק!');finish(room,current,rival);}
 else if(baseId==='adolfDivanu'){current.ultType='adolfAtomic';current.ultStartedAt=Date.now();current.ultUntil=current.ultStartedAt+1500;current.pose='adolf-atomic';current.hp=0;rival.hp=0;say(room,'☢️ אדולף דיוונו הפעיל פיצוץ אטומי! שני הלוחמים חוסלו — אין חסימה או חסינות.');finish(room,current,rival);}
 else if(baseId==='gingerBrown'){const dealt=hit(rival,1400);current.ultType='gingerBomb';current.ultStartedAt=Date.now();current.ultUntil=current.ultStartedAt+1800;current.pose='ginger-bomb';say(room,'💥 מיסטר ג\'ינג\'ר בראון הפיל תמונה מתפוצצת מהשמיים וגרם '+dealt+' נזק!');finish(room,current,rival);}
 else if(baseId==='eladAir'){const dealt=hit(rival,current.phase===2?375:350);current.ultType='eladAir';current.ultStartedAt=Date.now();current.ultUntil=current.ultStartedAt+850;current.ultStartX=current.x??(index===0?0.28:0.72);current.ultTargetX=rival.x??(index===0?0.72:0.28);current.x=current.ultTargetX;current.pose='air-dash';say(room,'🌪️ אלעד עף במהירות מטורפת לצד היריב וגרם '+dealt+' נזק!');finish(room,current,rival);}
 else if(baseId==='eitanBurp'){const dealt=hit(rival,200);current.ultType='eitanBurp';current.ultStartedAt=Date.now();current.ultUntil=current.ultStartedAt+1000;current.pose='burp';say(room,'💨 איתן ירק גיהוק עוצמתי וגרם '+dealt+' נזק!');finish(room,current,rival);}
 else if(current.id==='franklin'||current.id==='franklinPlus'){const stolen=current.id==='franklinPlus'?900:70;const dealt=hit(rival,stolen);current.ultType=current.id==='franklinPlus'?'franklinPlus':'franklin';current.ultStartedAt=Date.now();current.ultUntil=current.ultStartedAt+1500;current.ultStartX=current.x??(index===0?0.28:0.72);current.ultTargetX=rival.x??(index===0?0.72:0.28);current.pose='franklin-dash';say(room,'💚 '+current.name+' זינק אל היריב, גנב '+dealt+' חיים וחזר למקום — בלי ריפוי עצמי!');finish(room,current,rival);}
 else if(baseId==='jeffrey'){current.ultType='jeffrey';current.ultStartedAt=Date.now();current.ultUntil=current.ultStartedAt+5000;current.pose='jeffrey-ult';say(room,'🌌 '+current.name+' שינה את הזירה! למשך 5 שניות הנזק שלו כפול.');}
 else if(baseId==='didi'){current.ultType='didi';current.ultStartedAt=Date.now();current.ultUntil=current.ultStartedAt+5000;current.pose='didi-ult';say(room,'🔫 '+current.name+' שדרג את הקליעים! למשך 5 שניות הם גורמים נזק כפול.');}
 else if(baseId==='kim'){const dealt=hit(rival,70);current.ultType='kim';current.ultStartedAt=Date.now();current.ultUntil=current.ultStartedAt+1600;current.ultStartX=index===0?-0.12:1.12;current.ultTargetX=rival.x??(index===0?0.72:0.28);current.pose='kim-tank';say(room,'🚜 קים שלחה טנק שחצה את הזירה ופגע ביריב ב־'+dealt+' נזק!');finish(room,current,rival);}
 else if(baseId==='robot'){const dealt=hit(rival,120);current.ultType='rocket';current.ultUntil=Date.now()+1600;current.pose='rocket';say(room,'🚀 הרובוט שיגר טיל אדיר וגרם '+dealt+' נזק!');finish(room,current,rival);}
 else if(baseId==='shavuta'){current.lemonUntil=Date.now()+2500;current.ultType='lemon';current.ultUntil=current.lemonUntil;current.hp=Math.min(current.maxHp,current.hp+Math.round(current.maxHp*(current.id==='shavutaSecret'?0.75:0.25)));current.pose='lemon';say(room,'🍋 '+current.name+' הפך ללימון! חסינות ל־2.5 שניות וריפוי של 25% מהחיים.');}
 else if(baseId==='asif'){const totalDamage=current.id==='asifSecret'?210:70;const perQuake=Math.floor(totalDamage/3);const damages=[perQuake,perQuake,totalDamage-perQuake*2];let totalDealt=0;for(const damage of damages)totalDealt+=hit(rival,damage);const selfDamage=Math.round(attackPower*0.5);current.hp=Math.max(0,current.hp-selfDamage);current.ultType='quakes';current.ultUntil=Date.now()+1800;current.jumpUntil=current.ultUntil;current.jumpStartedAt=Date.now();current.pose='triple-ult';say(room,'🌋 '+current.name+' קפץ פיזית 3 פעמים! שלוש רעידות אדמה גרמו יחד '+totalDealt+' נזק ליריב ו־'+selfDamage+' לעצמו.');finish(room,current,rival);}
 else if(baseId==='decohen'){const dealt=hit(rival,current.id==='decohenSecret'?135:45);current.ultType='decohenTransform';current.ultUntil=Date.now()+6000;current.pose='toe-ult';say(room,'👍 דה כהן הפעיל אולטימייט בוהן וגרם '+dealt+' נזק!');finish(room,current,rival);}
 else{const dealt=hit(rival,Math.round(attackPower*1.5));current.ultType='ball';current.ultUntil=Date.now()+900;current.pose='ult';say(room,'⚡ כדור ההבזק של '+current.name+' פגע בוודאות מכל מרחק וגרם '+dealt+' נזק!');finish(room,current,rival);}
 }else if(data.action!=='bot_tick'){return error('Unknown action.',400);}
 if((room.mode==='bot'||room.mode==='boss'||room.mode==='story'||room.mode==='worldBot')&&room.status==='fighting'&&Date.now()>=(room.botNextAt||0)){const bot=room.players[1];const human=room.players[0];const botSpec=specs[bot.id];const botX=bot.x??0.72;const humanX=human.x??0.28;const botZ=bot.z??0.28;const humanZ=human.z??0.72;const dx=humanX-botX;const dz=room.arena3d?humanZ-botZ:0;const distance=Math.hypot(dx,dz);const directionX=distance>0.0001?dx/distance:0;const directionZ=distance>0.0001?dz/distance:0;bot.facing=directionX>=0?1:-1;const worldDifficulty=room.botDifficulty||'normal';const worldDamageScale=worldDifficulty==='easy'?0.72:worldDifficulty==='hard'?1.14:0.92;room.botNextAt=Date.now()+(room.mode==='worldBot'?(worldDifficulty==='easy'?1300:worldDifficulty==='hard'?650:900):(room.mode==='boss'||room.mode==='story'?1450:620));const botRange=room.arena3d?Math.min(botSpec.range,0.115):botSpec.range;if(distance>botRange*0.88){bot.x=Math.max(0.08,Math.min(0.92,botX+directionX*(room.arena3d?0.045:0.055)));if(room.arena3d)bot.z=Math.max(0.08,Math.min(0.92,botZ+directionZ*0.045));bot.pose='walk';}else if((room.mode==='boss'&&bot.charge>=100)||(room.mode==='story'&&bot.charge>=100)){const dealt=hit(human,room.mode==='story'?16+(room.storyEpisode||1)*2:120);bot.charge=0;bot.ultType='rocket';bot.ultUntil=Date.now()+1600;bot.attackUntil=Date.now()+500;say(room,room.mode==='story'?'☄️ היצור הקוסמי שחרר גל אנרגיה ופגע בך ב־'+dealt+' נזק!':'🚀 הבוס שיגר טיל ופגע בך ב־'+dealt+' נזק!');finish(room,bot,human);}else if((room.mode==='bot'||room.mode==='worldBot')&&((bot.charge>=botSpec.cost&&botSpec.cost>0)||(room.botSpecial&&bot.charge>=48))&&Math.random()<(room.mode==='worldBot'?(worldDifficulty==='hard'?0.34:worldDifficulty==='easy'?0.12:0.22):0.18)){const dealt=hit(human,room.botSpecial?120:Math.round((bot.attack??botSpec.attack)*1.5));bot.charge=0;bot.ultType=room.botSpecial?'rocket':'ball';bot.ultUntil=Date.now()+(room.botSpecial?1600:900);bot.attackUntil=Date.now()+340;say(room,room.botSpecial?'🚀 הבוט המיוחד שיגר טיל סודי וגרם '+dealt+' נזק!':'🤖 הבוט השתמש במתקפה מיוחדת וגרם '+dealt+' נזק!');finish(room,bot,human);}else if(Math.random()<(room.mode==='worldBot'?(worldDifficulty==='hard'?0.3:worldDifficulty==='easy'?0.08:0.18):0.2)){bot.guarding=true;bot.pose='guard';say(room,'🤖 הבוט מתגונן!');}else{const rawBotDamage=bot.attack??botSpec.attack;const dealt=hit(human,room.mode==='worldBot'?Math.max(1,Math.round(rawBotDamage*worldDamageScale)):rawBotDamage);bot.attackUntil=Date.now()+340;bot.attackType='attack';bot.pose='attack';bot.charge=Math.min(100,bot.charge+(room.mode==='boss'||room.mode==='story'?25:room.mode==='worldBot'?(worldDifficulty==='hard'?18:worldDifficulty==='easy'?9:13):12));say(room,'🤖 הבוט נתן אגרוף וגרם '+dealt+' נזק.');finish(room,bot,human);}}
 else if(data.action==='bot_tick'){return json({room});}
 if(!(await saveRoom(room)))return error('ROOM_CONFLICT',409);return json({room});}],

 'POST /api/presence/ping':[async({body}:any)=>{
   const data=(body||{}) as {clientId?:string;nickname?:string;character?:Id;hpLevel?:number;damageLevel?:number;worldGear?:string[];inMatch?:boolean};
   if(typeof data.clientId!=='string'||! /^[a-f0-9-]{36}$/i.test(data.clientId))return error('Invalid player session.',400);
   const nickname=String(data.nickname||'Player').trim().replace(/\s+/g,' ').slice(0,20)||'Player';
   const id='presence_'+data.clientId;
   const record={id,kind:'presence',clientId:data.clientId,nickname,character:validId(data.character)?data.character:'shavuta',hpLevel:Math.max(0,Math.min(5,Number(data.hpLevel)||0)),damageLevel:Math.max(0,Math.min(5,Number(data.damageLevel)||0)),worldGear:Array.isArray(data.worldGear)?data.worldGear.filter(item=>typeof item==='string').slice(0,3):[],inMatch:!!data.inMatch,updatedAt:Date.now()};
   const [existing]=await db.get<any>(TABLE,[id]);
   if(existing){const [saved]=await db.tx.update(TABLE,[{id,record,if:{updatedAt:existing.updatedAt}}],{patch:true});if(!saved)return error('PRESENCE_CONFLICT',409);}
   else {const [created]=await db.tx.add(TABLE,[record as unknown as Record<string,unknown>]);if(!created)return error('Could not publish online status.',503);}
   return json({ok:true});
 }],
 'POST /api/presence/list':[async()=>{
   const rows=await db.list<any>(TABLE,5000);const now=Date.now();
   const players=rows.filter(item=>item.kind==='presence'&&now-Number(item.updatedAt||0)<45000&&!item.inMatch)
     .map(item=>({clientId:item.clientId,nickname:item.nickname,updatedAt:item.updatedAt}))
     .sort((a,b)=>String(a.nickname).localeCompare(String(b.nickname))).slice(0,100);
   return json({players});
 }],
 'POST /api/invites/send':[async({body}:any)=>{
   const data=(body||{}) as {fromId?:string;toId?:string;nickname?:string;character?:Id;hpLevel?:number;damageLevel?:number;worldGear?:string[]};
   if(typeof data.fromId!=='string'||typeof data.toId!=='string'||! /^[a-f0-9-]{36}$/i.test(data.fromId)||! /^[a-f0-9-]{36}$/i.test(data.toId)||data.fromId===data.toId||!validId(data.character))return error('Invalid invitation.',400);
   const [target]=await db.get<any>(TABLE,['presence_'+data.toId]);
   if(!target||target.kind!=='presence'||Date.now()-Number(target.updatedAt||0)>45000||target.inMatch)return error('השחקן כבר לא זמין.',409);
   const now=Date.now();const id='invite_'+crypto.randomUUID();
   const record={id,kind:'game_invite',fromId:data.fromId,toId:data.toId,fromName:String(data.nickname||'Player').slice(0,20),character:data.character,hpLevel:data.hpLevel||0,damageLevel:data.damageLevel||0,worldGear:Array.isArray(data.worldGear)?data.worldGear.filter(item=>typeof item==='string').slice(0,3):[],status:'pending',createdAt:now,updatedAt:now};
   const [created]=await db.tx.add(TABLE,[record as unknown as Record<string,unknown>]);
   if(!created)return error('לא הצלחנו לשלוח הזמנה.',503);
   return json({sent:true});
 }],
 'POST /api/invites/inbox':[async({body}:any)=>{
   const data=(body||{}) as {clientId?:string};
   if(typeof data.clientId!=='string'||! /^[a-f0-9-]{36}$/i.test(data.clientId))return error('Invalid player session.',400);
   const rows=await db.list<any>(TABLE,5000);const now=Date.now();
   const invites=rows.filter(item=>item.kind==='game_invite'&&(item.toId===data.clientId||item.fromId===data.clientId)&&now-Number(item.createdAt||0)<120000)
     .sort((a,b)=>Number(b.createdAt)-Number(a.createdAt)).slice(0,30);
   return json({invites});
 }],
 'POST /api/invites/respond':[async({body}:any)=>{
   const data=(body||{}) as {clientId?:string;inviteId?:string;accept?:boolean;nickname?:string;character?:Id;hpLevel?:number;damageLevel?:number;worldGear?:string[]};
   if(typeof data.clientId!=='string'||typeof data.inviteId!=='string'||!/^invite_[a-f0-9-]{36}$/i.test(data.inviteId))return error('Invalid invitation.',400);
   const [invite]=await db.get<any>(TABLE,[data.inviteId]);
   if(!invite||invite.kind!=='game_invite'||invite.toId!==data.clientId||invite.status!=='pending'||Date.now()-Number(invite.createdAt||0)>120000)return error('ההזמנה כבר לא זמינה.',409);
   if(!data.accept){
     const next={...invite,status:'declined',updatedAt:Date.now()};
     const [saved]=await db.tx.update(TABLE,[{id:invite.id,record:next,if:{updatedAt:invite.updatedAt}}],{patch:true});
     if(!saved)return error('INVITE_CONFLICT',409);
     return json({declined:true});
   }
   if(!validId(data.character))return error('Choose a fighter.',400);
   const roomId=makeCode();
   const room:Room={id:roomId,status:'fighting',mode:'friend',players:[makePlayer(invite.character,invite.fromName,0,{hpLevel:invite.hpLevel,damageLevel:invite.damageLevel,worldGear:invite.worldGear}),makePlayer(data.character,data.nickname||'Player',1,{hpLevel:data.hpLevel,damageLevel:data.damageLevel,worldGear:data.worldGear})],log:['הזמנה התקבלה! הקרב מתחיל.'],updatedAt:Date.now()};
   const [created]=await db.tx.add(TABLE,[room as unknown as Record<string,unknown>]);
   if(!created)return error('Could not create match.',503);
   const next={...invite,status:'accepted',roomId,updatedAt:Date.now()};
   const [saved]=await db.tx.update(TABLE,[{id:invite.id,record:next,if:{updatedAt:invite.updatedAt}}],{patch:true});
   if(!saved)return error('INVITE_CONFLICT',409);
   return json({room,playerIndex:1});
 }],
 'POST /api/feedback/submit':[async({body}:any)=>{
   const data=(body||{}) as {category?:string;message?:string;nickname?:string;playerId?:string};
   const categories=['idea','bug','other'];
   const category=String(data.category||'other');
   const message=String(data.message||'').trim();
   if(!categories.includes(category))return error('Choose a valid feedback category.',400);
   if(message.length<5)return error('Please write at least 5 characters.',400);
   if(message.length>800)return error('Feedback is too long (800 character maximum).',400);
   const record={id:'feedback_'+crypto.randomUUID(),kind:'feedback',category,message,nickname:String(data.nickname||'Guest').trim().slice(0,20)||'Guest',playerId:typeof data.playerId==='string'&&/^[a-f0-9-]{36}$/i.test(data.playerId)?data.playerId:'',status:'new',createdAt:Date.now(),updatedAt:Date.now()};
   const [created]=await db.tx.add(TABLE,[record as unknown as Record<string,unknown>]);
   if(!created)return error('Could not save feedback. Please try again.',503);
   return json({saved:true});
 }],
 'POST /api/admin/feedback/list':[async({body}:any)=>{
   const data=(body||{}) as {adminKey?:string};
   if(!isAdminKey(data.adminKey))return error('ADMIN_AUTH_REQUIRED',403);
   const rows=await db.list<any>(TABLE,500);
   const feedback=rows.filter(item=>typeof item.id==='string'&&item.id.startsWith('feedback_')&&item.kind==='feedback')
     .sort((a,b)=>Number(b.createdAt||b.updatedAt)-Number(a.createdAt||a.updatedAt)).slice(0,200);
   return json({feedback});
 }],
 'POST /api/admin/feedback/status':[async({body}:any)=>{
   const data=(body||{}) as {adminKey?:string;id?:string;status?:string};
   if(!isAdminKey(data.adminKey))return error('ADMIN_AUTH_REQUIRED',403);
   if(typeof data.id!=='string'||!/^feedback_[a-f0-9-]{36}$/i.test(data.id)||!['new','reviewed'].includes(String(data.status)))return error('Invalid feedback update.',400);
   const [item]=await db.get<any>(TABLE,[data.id]);
   if(!item||item.kind!=='feedback')return error('FEEDBACK_NOT_FOUND',404);
   const next={...item,status:data.status,updatedAt:Date.now()};
   const [saved]=await db.tx.update(TABLE,[{id:item.id,record:next,if:{updatedAt:item.updatedAt}}],{patch:true});
   if(!saved)return error('FEEDBACK_UPDATE_CONFLICT',409);
   return json({saved:true});
 }],
 'POST /api/profile/create':[async({body}:any)=>{
   const data=(body||{}) as {id?:string;nickname?:string;recoveryKey?:string;profile?:Record<string,unknown>};
   if(!validProfileId(data.id)||!validRecoveryKey(data.recoveryKey)||!validProfileData(data.profile))return error('Invalid profile details.',400);
   const existing=await readPlayer(data.id);
   if(existing)return error('PROFILE_ALREADY_EXISTS',409);
   const now=Date.now();
   const record:StoredPlayer={id:data.id,nickname:String(data.nickname||'Player').slice(0,20),recoveryHash:await hashRecoveryKey(data.recoveryKey),profile:data.profile,updatedAt:now};
   const [created]=await db.tx.add(TABLE,[record as unknown as Record<string,unknown>]);
   if(!created)return error('Could not create player profile.',503);
   return json({profile:{id:record.id,nickname:record.nickname,data:record.profile,updatedAt:record.updatedAt}});
 }],
 'POST /api/profile/load':[async({body}:any)=>{
   const data=(body||{}) as {id?:string;recoveryKey?:string};
   if(!validProfileId(data.id)||!validRecoveryKey(data.recoveryKey))return error('Enter a valid player ID and recovery code.',400);
   const player=await verifyPlayer(data.id,data.recoveryKey);
   if(!player)return error('PLAYER_NOT_FOUND_OR_INVALID_RECOVERY_CODE',403);
   const profile={...(player.profile||{})} as Record<string,any>;
   const granted=Array.isArray(profile.adminGrantedSecretFighters)?profile.adminGrantedSecretFighters.filter((id:string)=>id==='eladAir'||id==='eitanBurp'):[];
   const secrets=Array.isArray(profile.secretFighters)?profile.secretFighters.filter((id:string)=>typeof id==='string'&&id!=='eladAir'&&id!=='eitanBurp'):[];
   profile.secretFighters=[...new Set([...secrets,...granted])];
   return json({profile:{id:player.id,nickname:player.nickname,data:profile,updatedAt:player.updatedAt}});
 }],
 'POST /api/profile/save':[async({body}:any)=>{
   const data=(body||{}) as {id?:string;recoveryKey?:string;profile?:Record<string,unknown>;nickname?:string};
   if(!validProfileId(data.id)||!validRecoveryKey(data.recoveryKey)||!validProfileData(data.profile))return error('Invalid profile save request.',400);
   const player=await verifyPlayer(data.id,data.recoveryKey);
   if(!player)return error('PLAYER_NOT_FOUND_OR_INVALID_RECOVERY_CODE',403);
   const incoming={...(data.profile||{})} as Record<string,any>;
   const existing=player.profile||{};
   const granted=Array.isArray(existing.adminGrantedSecretFighters)?existing.adminGrantedSecretFighters.filter((id:string)=>id==='eladAir'||id==='eitanBurp'):[];
   const secrets=Array.isArray(incoming.secretFighters)?incoming.secretFighters.filter((id:string)=>typeof id==='string'&&id!=='eladAir'&&id!=='eitanBurp'):[];
   incoming.secretFighters=[...new Set([...secrets,...granted])];
   incoming.adminGrantedSecretFighters=granted;
   const next:StoredPlayer={...player,nickname:String(data.nickname||player.nickname||'Player').slice(0,20),profile:incoming,updatedAt:Date.now()};
   const [saved]=await db.tx.update(TABLE,[{id:player.id,record:next as unknown as Record<string,unknown>,if:{updatedAt:player.updatedAt}}],{patch:true});
   if(!saved)return error('PROFILE_SAVE_CONFLICT',409);
   return json({saved:true,updatedAt:next.updatedAt});
 }],

 'POST /api/admin/players':[async({body}:any)=>{
   const data=(body||{}) as {adminKey?:string;search?:string};
   if(!isAdminKey(data.adminKey))return error('ADMIN_AUTH_REQUIRED',403);
   const rows=await db.list<StoredPlayer>(TABLE,500);
   const search=String(data.search||'').trim().toLowerCase();
   const players=rows.filter(player=>validProfileId(player.id)&&!!player.recoveryHash)
     .filter(player=>!search||player.id.toLowerCase().includes(search)||String(player.nickname||'').toLowerCase().includes(search))
     .slice(0,200)
     .map(player=>{
       const p=player.profile||{};
       const unlocked:string[]=[];
       if(p.bibiUnlocked===true)unlocked.push('bibi');
       if(p.gokuUnlocked===true)unlocked.push('goku');
       if(p.franklinUnlocked===true)unlocked.push('franklinPlus');
       if(p.robotUnlocked===true||Number(p.robotWins)>=50)unlocked.push('robot');
       if(Array.isArray(p.secretFighters))for(const id of p.secretFighters)if(typeof id==='string'&&!unlocked.includes(id))unlocked.push(id); if(Array.isArray(p.adminGrantedSecretFighters))for(const id of p.adminGrantedSecretFighters)if((id==='eladAir'||id==='eitanBurp')&&!unlocked.includes(id))unlocked.push(id);
       return {id:player.id,nickname:player.nickname||'Player',xp:Number(p.xp)||0,pirateTokens:Number(p.pirateTokens)||0,unlockedCharacters:unlocked,storyCompleted:Array.isArray(p.storyCompleted)?p.storyCompleted.filter((n:any)=>Number.isInteger(n)&&n>=1&&n<=10):[],updatedAt:player.updatedAt};
     });
   return json({players});
 }],
 'POST /api/admin/player/update':[async({body}:any)=>{
   const data=(body||{}) as {adminKey?:string;id?:string;action?:string;nickname?:string;amount?:number;characterId?:string;owned?:boolean;episode?:number;resetStory?:boolean};
   if(!isAdminKey(data.adminKey))return error('ADMIN_AUTH_REQUIRED',403);
   if(!validProfileId(data.id))return error('Invalid player ID.',400);
   const player=await readPlayer(data.id);
   if(!player)return error('PLAYER_NOT_FOUND',404);
   const profile={...(player.profile||{})} as Record<string,any>;
   const safeAmount=Math.max(0,Math.min(100000000,Math.floor(Number(data.amount)||0)));
   if(data.action==='nickname'){
     const name=String(data.nickname||'').trim().replace(/\s+/g,' ').slice(0,20);
     if(name.length<2)return error('Nickname must be at least 2 characters.',400);
     profile.nickname=name; player.nickname=name;
   }else if(data.action==='xp'){
     profile.xp=Math.max(0,Math.min(100000000,(Number(profile.xp)||0)+(Number(data.amount)<0?-safeAmount:safeAmount)));
   }else if(data.action==='tokens'){
     profile.pirateTokens=Math.max(0,Math.min(100000000,(Number(profile.pirateTokens)||0)+(Number(data.amount)<0?-safeAmount:safeAmount)));
   }else if(data.action==='character'){
     const characterId=String(data.characterId||'');
     if(!validId(characterId))return error('Unknown character.',400);
     const owned=data.owned===true;
     const unlockable=['bibi','goku','franklinPlus','robot','sonGoku','saiknik','adminGuy','gingerBrown','adolfDivanu','rebeccaUpgraded','pizzaWhite','shavutaSecret','asifSecret','danielSecret','decohenSecret','jeffreySecret','didiSecret','kimSecret','eladAir','eitanBurp'].includes(characterId);
     const blocked=Array.isArray(profile.blockedCharacters)?profile.blockedCharacters.filter((id:any)=>typeof id==='string'):[];
     profile.blockedCharacters=owned?blocked.filter((id:string)=>id!==characterId):unlockable?blocked:[...new Set([...blocked,characterId])];
     if(unlockable){
       if(characterId==='bibi')profile.bibiUnlocked=owned;
       else if(characterId==='goku')profile.gokuUnlocked=owned;
       else if(characterId==='franklinPlus')profile.franklinUnlocked=owned;
       else if(characterId==='robot'){profile.robotUnlocked=owned;if(!owned)profile.robotWins=0;else profile.robotWins=Math.max(50,Number(profile.robotWins)||0);}
       else{
         if(characterId==='eladAir'||characterId==='eitanBurp'){
           const granted=Array.isArray(profile.adminGrantedSecretFighters)?profile.adminGrantedSecretFighters.filter((id:any)=>id==='eladAir'||id==='eitanBurp'):[];
           profile.adminGrantedSecretFighters=owned?[...new Set([...granted,characterId])]:granted.filter((id:string)=>id!==characterId);
           const secrets=Array.isArray(profile.secretFighters)?profile.secretFighters.filter((id:any)=>typeof id==='string'&&id!=='eladAir'&&id!=='eitanBurp'):[];
           profile.secretFighters=[...new Set([...secrets,...profile.adminGrantedSecretFighters])];
         }else{
           const list=Array.isArray(profile.secretFighters)?profile.secretFighters.filter((id:any)=>typeof id==='string'): [];
           profile.secretFighters=owned?[...new Set([...list,characterId])]:list.filter((id:string)=>id!==characterId);
         }
       }
     }
     if(!owned&&(profile.pick===characterId||profile.lastPlayedCharacter===characterId)){profile.pick='shavuta';profile.lastPlayedCharacter='shavuta';}
   }else if(data.action==='story'){
     if(data.resetStory===true){profile.storyCompleted=[];}
     else {
       const episode=Math.max(1,Math.min(10,Math.floor(Number(data.episode)||1)));
       profile.storyCompleted=Array.from({length:episode-1},(_,index)=>index+1);
     }
   }else if(data.action==='reset'){
     profile.storyCompleted=[];
     profile.xp=0;profile.upgrades={};profile.premiumPassUnlocked=false;profile.passClaimed=[];
     profile.upgradedForms={};profile.bibiUnlocked=false;profile.gokuUnlocked=false;profile.franklinUnlocked=false;
     profile.robotWins=0;profile.robotUnlocked=false;profile.secretFighters=[];profile.blockedCharacters=[];profile.pirateTokens=0;
     profile.pick='shavuta';profile.lastPlayedCharacter='shavuta';
   }else{return error('Unknown admin action.',400);}
   const next:StoredPlayer={...player,profile,nickname:player.nickname,updatedAt:Date.now()};
   const [saved]=await db.tx.update(TABLE,[{id:player.id,record:next as unknown as Record<string,unknown>,if:{updatedAt:player.updatedAt}}],{patch:true});
   if(!saved)return error('PLAYER_UPDATE_CONFLICT',409);
   return json({saved:true,player:{id:next.id,nickname:next.nickname,xp:Number(profile.xp)||0,pirateTokens:Number(profile.pirateTokens)||0}});
 }],

};