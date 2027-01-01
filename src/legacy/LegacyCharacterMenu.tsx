import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { api, ws } from '../lib/appdeploy-client';
import { startArena3D, type GraphicsPreset } from '../arena3d';
import ThreeDWorld from './ThreeDWorld';
import { characters, spritePaths, type Id, type Character } from '../data/fighters';
import { getPick as getSavedPick, setPick as savePick } from '../data/unlocks';
import { worldShopCatalog, type WorldShopItem } from '../world3d-data';

const safeStorage = {
  getItem(key: string): string | null {
    try { return typeof window === 'undefined' ? null : (window as any).localStorage.getItem(key); }
    catch { return null; }
  },
  setItem(key: string, value: string): boolean {
    try {
      if (typeof window === 'undefined') return false;
      (window as any).localStorage.setItem(key, value);
      return true;
    } catch { return false; }
  }
};

function parseStored<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (Array.isArray(fallback)) return (Array.isArray(parsed) ? parsed : fallback) as T;
    if (fallback !== null && typeof fallback === 'object') {
      return (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback) as T;
    }
    return (typeof parsed === typeof fallback ? parsed : fallback) as T;
  } catch { return fallback; }
}

// Presence IDs are not authentication secrets. Fall back for older embedded browsers
// that do not implement createBrowserUuid(), so the whole game can still start.
function createBrowserUuid(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {}
  const bytes = new Uint8Array(16);
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  } catch {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
}

type UltType = 'lemon' | 'quakes' | 'ball' | 'toe' | 'nuke' | 'kamehameha' | 'franklin' | 'franklinPlus' | 'rocket' | 'jeffrey' | 'didi' | 'kim' | 'gokuTransform' | 'sonGokuTransform' | 'saiknikBox' | 'adminSpin' | 'gingerBomb' | 'decohenTransform' | 'adolfAtomic' | 'rebeccaGas' | 'pizzaWhite' | 'eladAir' | 'eitanBurp';
type Player = {
  id: Id;
  name: string;
  nickname?: string;
  hp: number;
  maxHp: number;
  charge: number;
  attack?: number;
  hpLevel?: number;
  damageLevel?: number;
  color: string;
  guarding?: boolean;
  dodgeUntil?: number;
  lemonUntil?: number;
  x?: number;
  z?: number;
  facing?: number;
  pose?: string;
  attackUntil?: number;
  attackType?: string;
  jumpUntil?: number;
  jumpStartedAt?: number;
  ultType?: UltType;
  ultUntil?: number;
  ultStartedAt?: number;
  ultStartX?: number;
  ultTargetX?: number;
  storySuit?: boolean;
  cosmicCreature?: boolean;
  worldGear?: string[];
};
type Room = {
  id: string;
  status: 'waiting' | 'fighting' | 'finished';
  players: Player[];
  log: string[];
  winner?: string;
  updatedAt?: number;
  mode?: 'bot' | 'boss' | 'friend' | 'story' | 'worldBot';
  storyEpisode?: number;
  botSpecial?: boolean;
  rewardXp?: number;
  rewardCredits?: number;
  arena3d?: boolean;
  botDifficulty?: 'easy' | 'normal' | 'hard';
  botNextAt?: number;
};
type QuestState = { day: string; week: string; daily: Record<QuestKey, number>; weekly: Record<QuestKey, number>; dailyClaimed: string[]; weeklyClaimed: string[] };
type QuestKey = 'botWins' | 'attacks' | 'ultimates' | 'guards' | 'dodges';

function questDay() { return new Date().toISOString().slice(0, 10); }
function questWeek() {
  const date = new Date();
  const day = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - day);
  return date.toISOString().slice(0, 10);
}
function emptyQuestState(): QuestState {
  return { day: questDay(), week: questWeek(), daily: { botWins: 0, attacks: 0, ultimates: 0, guards: 0, dodges: 0 }, weekly: { botWins: 0, attacks: 0, ultimates: 0, guards: 0, dodges: 0 }, dailyClaimed: [], weeklyClaimed: [] };
}
function loadQuestState(): QuestState {
  try {
    const saved = JSON.parse(safeStorage.getItem('street-fight-quests') || 'null') as QuestState | null;
    if (!saved) return emptyQuestState();
    const fresh = emptyQuestState();
    return {
      ...fresh,
      ...saved,
      daily: saved.day === fresh.day ? { ...fresh.daily, ...saved.daily } : fresh.daily,
      weekly: saved.week === fresh.week ? { ...fresh.weekly, ...saved.weekly } : fresh.weekly,
      dailyClaimed: saved.day === fresh.day ? saved.dailyClaimed || [] : [],
      weeklyClaimed: saved.week === fresh.week ? saved.weeklyClaimed || [] : []
    };
  } catch { return emptyQuestState(); }
}


function safeArc(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, start: number, end: number) { CanvasRenderingContext2D.prototype.arc.call(ctx, x, y, Math.max(0, Number.isFinite(radius) ? radius : 0), start, end); }

function drawLemon(ctx: CanvasRenderingContext2D, x: number, ground: number, image?: HTMLImageElement) {
  ctx.save();
  ctx.translate(x, ground - 31);
  ctx.rotate(-0.16);
  if (image && image.complete && image.naturalWidth > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, 43, 29, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(image, -48, -34, 96, 68);
    ctx.restore();
  } else {
    const skin = ctx.createLinearGradient(-35, -24, 34, 25);
    skin.addColorStop(0, '#fff59b');
    skin.addColorStop(0.28, '#e9ef4a');
    skin.addColorStop(0.72, '#b6d52a');
    skin.addColorStop(1, '#718f18');
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.moveTo(-39, -3);
    ctx.quadraticCurveTo(-25, -32, 0, -27);
    ctx.quadraticCurveTo(27, -30, 39, -4);
    ctx.quadraticCurveTo(24, 26, 0, 27);
    ctx.quadraticCurveTo(-28, 28, -39, -3);
    ctx.fill();
    ctx.fillStyle = '#d5e94a';
    ctx.beginPath();
    ctx.ellipse(-5, -12, 17, 5, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#557b20';
    ctx.beginPath();
    ctx.ellipse(4, -27, 8, 3, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#42742a';
    ctx.beginPath();
    ctx.ellipse(12, -32, 10, 4, -0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.save();
  ctx.fillStyle = '#f7f4c5';
  ctx.strokeStyle = '#4d651b';
  ctx.lineWidth = 3;
  ctx.font = '900 15px Heebo, sans-serif';
  ctx.textAlign = 'center';
  ctx.shadowColor = '#000';
  ctx.shadowBlur = 7;
  ctx.fillText('אני מיוחד', x, ground - 82);
  ctx.restore();
}

function drawDaniel(ctx: CanvasRenderingContext2D, x: number, ground: number, facing: number, jump: number, now: number) {
  ctx.save();
  ctx.translate(x, ground - jump);
  ctx.scale(facing, 1);
  ctx.fillStyle = '#062f47';
  ctx.beginPath();
  ctx.ellipse(0, -19, 22, 28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#65d9ff';
  ctx.fillRect(-17, -62, 34, 43);
  ctx.beginPath();
  safeArc(ctx, 0, -75, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#10232d';
  ctx.fillRect(-15, -83, 30, 7);
  ctx.fillStyle = '#fff';
  ctx.fillRect(4, -78, 4, 4);
  ctx.fillStyle = '#65d9ff';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-10, -53);
  ctx.lineTo(-27, -33);
  ctx.moveTo(10, -53);
  ctx.lineTo(29, -42);
  ctx.moveTo(-8, -20);
  ctx.lineTo(-20, -3);
  ctx.moveTo(8, -20);
  ctx.lineTo(22, -3);
  ctx.strokeStyle = '#65d9ff';
  ctx.stroke();
  ctx.strokeStyle = '#dff9ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-18, -87);
  ctx.lineTo(-4, -105);
  ctx.lineTo(4, -89);
  ctx.lineTo(15, -104);
  ctx.stroke();
  if (now < (now + 1)) {
    ctx.fillStyle = '#dff9ff';
    ctx.fillText('⚡', 28, -77);
  }
  ctx.restore();
}

function drawFighter(
  ctx: CanvasRenderingContext2D,
  player: Player,
  x: number,
  ground: number,
  face: number,
  now: number,
  images: Record<string, HTMLImageElement>,
  arenaWidth: number
) {
  const character = characters.find(item => item.id === player.id);
  if (!character) return;

  const jumping = !!player.jumpUntil && player.jumpUntil > now;
  const jumpProgress = jumping ? (player.jumpUntil! - now) / 500 : 0;
  const jumpDuration = player.ultType === 'quakes' && player.ultUntil && player.ultUntil > now ? 1800 : 650;
  const jumpProgressActual = jumping ? Math.max(0, Math.min(1, 1 - (player.jumpUntil! - now) / jumpDuration)) : 0;
  const jumpHeight = jumping ? Math.abs(Math.sin(jumpProgressActual * Math.PI * (player.ultType === 'quakes' ? 3 : 1))) * (player.ultType === 'quakes' ? 100 : 52) : 0;
  const lemon = !!player.lemonUntil && player.lemonUntil > now;
  const attacking = !!player.attackUntil && player.attackUntil > now;
  let drawX = x;
  if ((player.ultType === 'franklin' || player.ultType === 'franklinPlus') && player.ultUntil && player.ultUntil > now && player.ultStartedAt && typeof player.ultStartX === 'number' && typeof player.ultTargetX === 'number') {
    const progress = Math.max(0, Math.min(1, (now - player.ultStartedAt) / (player.ultUntil - player.ultStartedAt)));
    const dash = progress < 0.5 ? progress * 2 : (1 - progress) * 2;
    drawX = (player.ultStartX + (player.ultTargetX - player.ultStartX) * dash) * arenaWidth;
  }
  if (player.ultType === 'eladAir' && player.ultUntil && player.ultUntil > now && player.ultStartedAt && typeof player.ultStartX === 'number' && typeof player.ultTargetX === 'number') {
    const progress = Math.max(0, Math.min(1, (now - player.ultStartedAt) / (player.ultUntil - player.ultStartedAt)));
    drawX = (player.ultStartX + (player.ultTargetX - player.ultStartX) * progress) * arenaWidth;
  }
  const kickPose = player.attackType === 'kick';
  const isDidi = player.id === 'didi' || player.id === 'didiSecret';

  ctx.save();
  ctx.fillStyle = '#02080980';
  ctx.beginPath();
  ctx.ellipse(drawX, ground + 2, 31, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  if (lemon) {
    drawLemon(ctx, x, ground - jumpHeight, images.lemon);
  } else {
    const transformedKey = player.ultType === 'gokuTransform' ? 'gokuTransformed' : player.ultType === 'sonGokuTransform' ? 'sonGokuTransformed' : player.ultType === 'decohenTransform' ? 'decohenTransformed' : '';
    const transformedImage = transformedKey ? images[transformedKey] : undefined;
    const image = transformedImage?.complete && transformedImage.naturalWidth > 0 ? transformedImage : images[player.id];
    ctx.save();
    ctx.translate(drawX, ground - jumpHeight);
    if (player.ultType === 'adminSpin' && player.ultStartedAt) ctx.rotate((now - player.ultStartedAt) * 0.022);
    if (player.ultType === 'adolfAtomic' && player.ultStartedAt) { const t = Math.max(0, Math.min(1, (now - player.ultStartedAt) / 1100)); ctx.save(); ctx.globalAlpha = 1 - t; ctx.fillStyle = '#fff6bb'; ctx.shadowColor = '#ff6b21'; ctx.shadowBlur = 40; ctx.beginPath(); safeArc(ctx, 0, -60, 20 + t * 190, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
    if (player.ultType === 'eitanBurp' && player.ultStartedAt && player.ultUntil && player.ultUntil > now) { const t = Math.max(0, Math.min(1, (now - player.ultStartedAt) / (player.ultUntil - player.ultStartedAt))); ctx.save(); ctx.globalAlpha = 1 - t; ctx.fillStyle = '#a6e85b'; ctx.shadowColor = '#b7ff5c'; ctx.shadowBlur = 22; ctx.beginPath(); safeArc(ctx, 62 + t * 95, -72 - Math.sin(t * Math.PI) * 22, 12 + t * 20, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); safeArc(ctx, 76 + t * 110, -52 - Math.sin(t * Math.PI) * 28, 8 + t * 15, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
    ctx.scale(face, 1);
    ctx.fillStyle = '#101a20';
    ctx.fillRect(-42, -119, 84, 119);
    if (image && image.complete && image.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(-38, -115, 76, 111);
      ctx.clip();
      const sourceW = image.naturalWidth;
      const sourceH = image.naturalHeight;
      const crop = Math.min(sourceW, sourceH * 0.72);
      const sx = (sourceW - crop) / 2;
      const sy = Math.max(0, (sourceH - crop * 1.38) / 2);
      ctx.drawImage(image, sx, sy, crop, Math.min(sourceH - sy, crop * 1.38), -38, -115, 76, 111);
      ctx.restore();
    } else {
      ctx.fillStyle = character.color;
      ctx.fillRect(-24, -92, 48, 88);
      ctx.beginPath();
      safeArc(ctx, 0, -101, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(character.emoji, 0, -57);
    }
    ctx.strokeStyle = character.color;
    ctx.lineWidth = 4;
    ctx.strokeRect(-40, -117, 80, 115);
    if (player.storySuit) {
      ctx.save(); ctx.strokeStyle='#f4f7ff'; ctx.lineWidth=10; ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(-30,-52);ctx.lineTo(-39,-18);ctx.moveTo(30,-52);ctx.lineTo(39,-18);ctx.stroke();
      ctx.fillStyle='#e9f1f8';ctx.fillRect(-25,-48,50,42);ctx.fillStyle='#d64b35';ctx.fillRect(-24,-37,48,5);
      ctx.fillStyle='#245b9a';ctx.fillRect(-13,-30,26,15);ctx.fillStyle='#fff';ctx.font='bold 7px sans-serif';ctx.textAlign='center';ctx.fillText('NASA',0,-20);
      ctx.strokeStyle='#eaf7ff';ctx.lineWidth=5;ctx.beginPath();ctx.arc(0,-101,24,Math.PI*1.05,Math.PI*1.95);ctx.stroke();
      ctx.fillStyle='#a8ddff55';ctx.beginPath();ctx.ellipse(0,-101,22,24,0,Math.PI,Math.PI*2);ctx.fill();ctx.restore();
    }
    if (player.cosmicCreature) {
      ctx.save();ctx.globalAlpha=.72;ctx.strokeStyle='#b98cff';ctx.lineWidth=3;ctx.shadowColor='#9a63ff';ctx.shadowBlur=24;
      ctx.beginPath();ctx.arc(0,-60,48+Math.sin(now/170)*5,0,Math.PI*2);ctx.stroke();ctx.fillStyle='#b98cff';
      for(let i=0;i<6;i++){const a=now/700+i*Math.PI/3;ctx.beginPath();ctx.arc(Math.cos(a)*52,-60+Math.sin(a)*52,4,0,Math.PI*2);ctx.fill();}ctx.restore();
    }
    if (isDidi) { ctx.save(); const gun = images.didiGun; if (gun?.complete && gun.naturalWidth > 0) { ctx.drawImage(gun, 10, -79, 62, 39); } else { ctx.fillStyle = '#202b32'; ctx.strokeStyle = '#dceeff'; ctx.lineWidth = 3; ctx.fillRect(13, -70, 45, 10); ctx.fillRect(43, -67, 19, 4); ctx.fillRect(21, -61, 9, 15); ctx.strokeRect(13, -70, 45, 10); } ctx.restore(); }
    if (attacking && !isDidi) {
      const progress = 1 - Math.max(0, player.attackUntil! - now) / 320;
      const strike = Math.sin(progress * Math.PI);
      ctx.translate(strike * 11, -strike * 3);
      ctx.save();
      ctx.strokeStyle = kickPose ? '#ffb35b' : '#fff4b0';
      ctx.lineWidth = kickPose ? 15 : 12;
      ctx.lineCap = 'round';
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      if (kickPose) {
        ctx.moveTo(8, -25);
        ctx.lineTo(50 + strike * 35, -8 - strike * 25);
        ctx.lineTo(62 + strike * 25, -12 - strike * 20);
      } else {
        ctx.moveTo(10, -67);
        ctx.lineTo(48 + strike * 36, -61 - strike * 9);
        ctx.lineTo(61 + strike * 25, -57 - strike * 8);
      }
      ctx.stroke();
      ctx.fillStyle = '#fff8d0';
      ctx.font = '900 20px sans-serif';
      ctx.fillText(kickPose ? '💥' : '✦', 61 + strike * 28, kickPose ? -25 : -70);
      ctx.strokeStyle = '#fff7d0'; ctx.lineWidth = 3; ctx.globalAlpha = 0.8;
      ctx.beginPath(); safeArc(ctx, 58 + strike * 20, kickPose ? -22 : -62, 13 + strike * 15, -0.8, 0.8); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  if (player.id === 'asif' && player.jumpStartedAt && now - player.jumpStartedAt >= 380 && now - player.jumpStartedAt <= 1050) {
    const blastAge = now - player.jumpStartedAt - 380;
    const blast = Math.min(1, blastAge / 420);
    ctx.save();
    ctx.globalAlpha = 1 - blast;
    ctx.strokeStyle = '#ffb34f';
    ctx.lineWidth = 7 - blast * 4;
    ctx.shadowColor = '#ff6a21';
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.ellipse(x, ground - 4, 18 + blast * 112, 8 + blast * 31, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffcf69';
    for (let i = 0; i < 10; i++) {
      const angle = i * Math.PI / 5;
      const inner = 15 + blast * 22;
      const outer = 28 + blast * 65;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(angle) * inner, ground - 8 + Math.sin(angle) * inner * 0.35);
      ctx.lineTo(x + Math.cos(angle) * outer, ground - 8 + Math.sin(angle) * outer * 0.35);
      ctx.lineTo(x + Math.cos(angle + 0.16) * inner, ground - 8 + Math.sin(angle + 0.16) * inner * 0.35);
      ctx.fill();
    }
    ctx.restore();
  }

  if (player.ultType === 'quakes' && player.ultUntil && player.ultUntil > now) {
    const elapsed = 1800 - (player.ultUntil - now);
    for (let i = 0; i < 3; i++) {
      const phase = (elapsed - i * 270) / 650;
      if (phase >= 0 && phase <= 1) {
        ctx.strokeStyle = 'rgba(255,180,94,' + (1 - phase) + ')';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(x, ground - 2, 20 + phase * 86, 7 + phase * 19, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }      if (player.ultType === 'saiknikBox' && player.ultUntil && player.ultUntil > now) {
    ctx.save(); const pulse = 1 + Math.sin(now / 80) * 0.08; ctx.translate(x, ground - 118); ctx.scale(pulse, pulse); ctx.fillStyle = '#8a542a'; ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 4; ctx.fillRect(-22, -19, 44, 34); ctx.strokeRect(-22, -19, 44, 34); ctx.fillStyle = '#f5c75b'; ctx.fillRect(-5, -19, 10, 34); ctx.font = '900 13px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText('פליז קייסנט!', 0, -31); ctx.restore();
  }
  if (player.ultType === 'toe' && player.ultUntil && player.ultUntil > now) {
    ctx.save();
    ctx.font = '900 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.fillText('👍', x, ground - 82);
    ctx.font = '900 14px sans-serif';
    ctx.fillStyle = '#ffd8ff';
    ctx.fillText('אושוויץ אכלתה סקאם!', x, ground - 112);
    ctx.restore();
  }

  if (player.ultType === 'ball' && player.ultUntil && player.ultUntil > now) {
    ctx.save();
    ctx.shadowColor = '#65d9ff';
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#e9fbff';
    ctx.beginPath();
    safeArc(ctx, x + face * 42, ground - 70, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (player.ultType === 'rocket' && player.ultUntil && player.ultUntil > now) {
    const progress = Math.max(0, Math.min(1, 1 - (player.ultUntil - now) / 1600));
    ctx.save();
    ctx.translate(drawX + face * (24 + progress * 58), ground - jumpHeight - 91);
    ctx.rotate(face * -0.18);
    ctx.shadowColor = '#ff8a35'; ctx.shadowBlur = 20;
    ctx.fillStyle = '#dce8ee'; ctx.strokeStyle = '#657c8d'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(11, -5); ctx.lineTo(9, 17); ctx.lineTo(-9, 17); ctx.lineTo(-11, -5); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff5d36'; ctx.beginPath(); ctx.moveTo(-8, 12); ctx.lineTo(0, 31 + Math.sin(now / 35) * 5); ctx.lineTo(8, 12); ctx.fill();
    ctx.fillStyle = '#ffe7a1'; ctx.beginPath(); safeArc(ctx, 0, -7, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  if (player.guarding) {
    const pulse = 1 + Math.sin(now / 100) * 0.025;
    const orbit = now / 430;
    ctx.save();
    ctx.translate(drawX, ground - jumpHeight - 60);
    ctx.rotate(Math.sin(now / 360) * 0.035);
    ctx.scale(pulse, pulse);
    ctx.shadowColor = '#56dfff';
    ctx.shadowBlur = 22;
    const shield = ctx.createLinearGradient(-38, -55, 38, 58);
    shield.addColorStop(0, 'rgba(186,248,255,0.22)');
    shield.addColorStop(0.5, 'rgba(52,174,255,0.09)');
    shield.addColorStop(1, 'rgba(24,91,190,0.04)');
    ctx.fillStyle = shield;
    ctx.strokeStyle = '#a8f3ff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 40, 59, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#ffffffcc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 34, 52, orbit * 0.12, orbit, orbit + Math.PI * 1.35);
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const angle = orbit + i * Math.PI * 2 / 3;
      ctx.fillStyle = i === 0 ? '#ffffff' : '#77eaff';
      ctx.beginPath();
      safeArc(ctx, Math.cos(angle) * 40, Math.sin(angle) * 59, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  if ((player.ultType === 'franklin' || player.ultType === 'franklinPlus') && player.ultUntil && player.ultUntil > now) {
    ctx.save(); ctx.font = '900 27px sans-serif'; ctx.textAlign = 'center'; ctx.shadowColor = '#4dffad'; ctx.shadowBlur = 22;
    ctx.fillStyle = '#caffdf'; ctx.fillText('♥', drawX + (player.facing || 1) * 30, ground - 91);
    ctx.font = '900 12px sans-serif'; ctx.fillText(player.ultType === 'franklinPlus' ? '−900 HP' : '−70 HP', drawX, ground - 133); ctx.restore();
  }
  ctx.restore();
}

function Arena({ room, mode = '2d', playerIndex = 0, graphicsPreset = 'medium', showFps = false, localMovementRef }: { room: Room; mode?: '2d' | '3d'; playerIndex?: number; graphicsPreset?: GraphicsPreset; showFps?: boolean; localMovementRef: { current: { roomId: string; playerIndex: number; x: number; z: number; lastInputAt: number } | null } }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const webglCanvas = useRef<HTMLCanvasElement>(null);
  const latestRoom = useRef(room);
  latestRoom.current = room;
  const images = useRef<Record<string, HTMLImageElement>>({});
  const visualPositions = useRef<Record<string, number>>({});
  const [fps, setFps] = useState(0);

  useEffect(() => {
    const element = webglCanvas.current;
    if (mode !== '3d' || !element) return;
    return startArena3D(element, () => {
      const current = latestRoom.current;
      const players = current.players.map(player => ({ ...player, photo: spritePaths[player.id] || '' }));
      const movement = localMovementRef.current;
      if (movement?.roomId === current.id && players[movement.playerIndex]) {
        players[movement.playerIndex] = { ...players[movement.playerIndex], x: movement.x, z: movement.z, pose: 'walk' };
      }
      return players;
    }, () => playerIndex, graphicsPreset, showFps ? setFps : undefined);
  }, [mode, playerIndex, graphicsPreset, showFps, localMovementRef]);

  useEffect(() => {
    for (const id of ['shavuta', 'asif', 'daniel', 'decohen', 'bibi', 'goku', 'gokuNormal', 'sonGoku', 'saiknik', 'adminGuy', 'gingerBrown', 'franklin', 'franklinPlus', 'robot', 'jeffrey', 'didi', 'kim', 'jeffreySecret', 'didiSecret', 'kimSecret', 'adolfDivanu', 'rebecca', 'rebeccaUpgraded', 'pizzaWhite', 'eladAir', 'eitanBurp'] as Id[]) {
      const image = new Image();
      image.src = spritePaths[id] || '';
      images.current[id] = image;
    }
    const lemonImage = new Image();
    lemonImage.src = '/resources/lemon-photo.png';
    images.current.lemon = lemonImage;
    for (const [key, path] of Object.entries({ jeffreyBackground: '/resources/jeffrey-ultimate-background.png', didiProjectile: '/resources/didi-projectile.png', didiUltimateProjectile: '/resources/didi-ultimate-projectile.png', didiGun: '/resources/didi-gun.png', pizzaWhiteProjectile: '/resources/pizza-white-ultimate-projectile.png', gokuTransformed: '/resources/goku-transformed.png', sonGokuTransformed: '/resources/son-goku-transformed.png', decohenTransformed: '/resources/decohen-transformed.png', gingerBomb: '/resources/mr-ginger-brown-ultimate.png' })) { const image = new Image(); image.src = path; images.current[key] = image; }
  }, []);

  useEffect(() => {
    let raf = 0;
    const paint = () => {
      const element = canvas.current;
      if (!element) return;
      const width = element.clientWidth;
      const height = element.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (element.width !== Math.round(width * dpr) || element.height !== Math.round(height * dpr)) {
        element.width = Math.round(width * dpr);
        element.height = Math.round(height * dpr);
      }
      const ctx = element.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (room.players.some(p => p.id === 'didi' || p.id === 'didiSecret')) { ctx.translate(width * 0.05, 0); ctx.scale(0.9, 1); }

      if (mode === '3d') {
        // Keep the sprite/effects canvas transparent so the real WebGL scene shows through.
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        ctx.restore();
      } else {
      const sky = ctx.createLinearGradient(0, 0, 0, height);
      sky.addColorStop(0, '#101e38');
      sky.addColorStop(0.52, '#364b56');
      sky.addColorStop(1, '#b77853');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);
      const jeffreyActive = room.players.some(player => (player.id === 'jeffrey' || player.id === 'jeffreySecret') && player.ultType === 'jeffrey' && !!player.ultUntil && player.ultUntil > Date.now());
      const ultimateBackground = images.current.jeffreyBackground;
      if (jeffreyActive && ultimateBackground?.complete && ultimateBackground.naturalWidth > 0) { ctx.drawImage(ultimateBackground, 0, 0, width, height); ctx.fillStyle = '#090b1b66'; ctx.fillRect(0, 0, width, height); }

      ctx.fillStyle = '#f3b66b20';
      ctx.beginPath();
      safeArc(ctx, width * 0.5, height * 0.43, 70, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < 15; i++) {
        const buildingWidth = 26 + (i * 19 % 38);
        const buildingHeight = 42 + (i * 29 % 86);
        const bx = i * width / 14 - buildingWidth / 2;
        ctx.fillStyle = i % 2 ? '#192b39' : '#263740';
        ctx.fillRect(bx, height * 0.72 - buildingHeight, buildingWidth, buildingHeight);
        for (let y = height * 0.72 - buildingHeight + 10; y < height * 0.72 - 7; y += 14) {
          for (let x = bx + 7; x < bx + buildingWidth - 3; x += 12) {
            ctx.fillStyle = '#ffd58a55';
            ctx.fillRect(x, y, 4, 5);
          }
        }
      }

      if (mode === '3d') {
        // Perspective arena floor: a deep trapezoid with converging floor seams.
        const horizonY = height * 0.61;
        const frontY = height * 1.04;
        const inset = width * 0.035;
        const floor = ctx.createLinearGradient(0, horizonY, 0, height);
        floor.addColorStop(0, '#344c60');
        floor.addColorStop(0.42, '#182b3b');
        floor.addColorStop(1, '#07121e');
        ctx.beginPath();
        ctx.moveTo(width * 0.39, horizonY);
        ctx.lineTo(width * 0.61, horizonY);
        ctx.lineTo(width + inset, frontY);
        ctx.lineTo(-inset, frontY);
        ctx.closePath();
        ctx.fillStyle = floor;
        ctx.fill();
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(width * 0.39, horizonY);
        ctx.lineTo(width * 0.61, horizonY);
        ctx.lineTo(width + inset, frontY);
        ctx.lineTo(-inset, frontY);
        ctx.closePath();
        ctx.clip();
        for (let i = -7; i <= 7; i++) {
          const bottomX = width / 2 + i * width * 0.105;
          ctx.strokeStyle = i === 0 ? '#72d9ff55' : '#9bdcff25';
          ctx.lineWidth = i === 0 ? 2 : 1;
          ctx.beginPath();
          ctx.moveTo(width / 2 + i * width * 0.016, horizonY);
          ctx.lineTo(bottomX, frontY);
          ctx.stroke();
        }
        for (let i = 1; i <= 9; i++) {
          const t = (i / 9) ** 1.75;
          const y = horizonY + (frontY - horizonY) * t;
          ctx.strokeStyle = '#a9dfff' + Math.round(10 + t * 30).toString(16).padStart(2, '0');
          ctx.lineWidth = 1 + t * 1.2;
          ctx.beginPath();
          ctx.moveTo(-inset, y);
          ctx.lineTo(width + inset, y);
          ctx.stroke();
        }
        ctx.restore();
        // Raised front edge and luminous side rails sell the arena depth.
        ctx.strokeStyle = '#69d9ff';
        ctx.shadowColor = '#39bfff';
        ctx.shadowBlur = 18;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(width * 0.39, horizonY);
        ctx.lineTo(-inset, frontY);
        ctx.moveTo(width * 0.61, horizonY);
        ctx.lineTo(width + inset, frontY);
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#b7edff';
        ctx.fillRect(0, horizonY - 3, width, 4);
        const glow = ctx.createRadialGradient(width / 2, height * 0.73, 4, width / 2, height * 0.73, width * 0.48);
        glow.addColorStop(0, '#3bbfff22');
        glow.addColorStop(1, '#3bbfff00');
        ctx.fillStyle = glow;
        ctx.fillRect(0, horizonY, width, height - horizonY);
      } else {
        ctx.fillStyle = '#202b29';
        ctx.fillRect(0, height * 0.74, width, height * 0.26);
        ctx.fillStyle = '#e4b779';
        ctx.fillRect(0, height * 0.74, width, 5);
        ctx.fillStyle = '#111d20';
        ctx.fillRect(0, height * 0.74 + 5, width, 5);
        ctx.strokeStyle = '#ffffff14';
        ctx.lineWidth = 1;
        for (let i = 0; i < 11; i++) {
          ctx.beginPath();
          ctx.moveTo(i * width / 10, height * 0.75);
          ctx.lineTo(i * width / 10, height);
          ctx.stroke();
        }
      }

      }

      if (mode === '3d') {
        // WebGL owns the entire 3D fight. Do not paint the legacy 2D fighters or effects over it.
        raf = requestAnimationFrame(paint);
        return;
      }

      ctx.fillStyle = '#ffffffb0';
      ctx.font = '800 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('STREET ARENA  ·  ROUND 01', width / 2, 18);

      room.players.forEach((player, index) => {
        const targetX = Math.max(48, Math.min(width - 48, (player.x ?? (index === 0 ? 0.28 : 0.72)) * width));
        const visualKey = room.id + ':' + index;
        const previousX = visualPositions.current[visualKey] ?? targetX;
        const x = previousX + (targetX - previousX) * 0.38;
        visualPositions.current[visualKey] = Math.abs(targetX - x) < 0.5 ? targetX : x;
        // Fighters remain the original 2D game sprites in both arena modes.
        drawFighter(ctx, player, x, height * 0.74, player.facing ?? (index === 0 ? 1 : -1), Date.now(), images.current, width);
        ctx.fillStyle = '#071116dc';
        ctx.fillRect(x - 51, height * 0.74 + 12, 102, 21);
        ctx.fillStyle = player.color;
        ctx.font = '800 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(player.name.slice(0, 17), x, height * 0.74 + 26);
      });

      room.players.forEach((attacker, attackerIndex) => {
        if (attacker.ultType === 'rebeccaGas' && attacker.ultUntil && attacker.ultUntil > Date.now()) {
          const target = room.players[1 - attackerIndex];
          if (target) { const gx = Math.max(48, Math.min(width - 48, (target.x ?? (attackerIndex === 0 ? 0.72 : 0.28)) * width)); const pulse = 0.8 + Math.sin(Date.now() / 190) * 0.18; ctx.save(); ctx.globalAlpha = 0.22; ctx.fillStyle = '#39ff59'; ctx.shadowColor = '#4dff55'; ctx.shadowBlur = 30; for (let i = 0; i < 7; i++) { const a = i * Math.PI * 2 / 7 + Date.now() / 800; ctx.beginPath(); safeArc(ctx, gx + Math.cos(a) * (18 + i * 4), height * 0.74 - 62 + Math.sin(a) * 17, (15 + (i % 3) * 6) * pulse, 0, Math.PI * 2); ctx.fill(); } ctx.restore(); }
        }
        if (attacker.ultType === 'pizzaWhite' && attacker.ultUntil && attacker.ultUntil > Date.now() && attacker.ultStartedAt) {
          const target = room.players[1 - attackerIndex]; if (target) { const progress = Math.max(0, Math.min(1, (Date.now() - attacker.ultStartedAt) / (attacker.ultUntil - attacker.ultStartedAt))); const sx = (attacker.x ?? (attackerIndex === 0 ? 0.28 : 0.72)) * width; const tx = (target.x ?? (attackerIndex === 0 ? 0.72 : 0.28)) * width; const px = sx + (tx - sx) * progress; const projectile = images.current.pizzaWhiteProjectile; if (projectile?.complete && projectile.naturalWidth > 0) ctx.drawImage(projectile, px - 34, height * 0.74 - 112, 68, 68); else { ctx.save(); ctx.fillStyle = '#f5d38b'; ctx.shadowColor = '#fff1a8'; ctx.shadowBlur = 20; ctx.beginPath(); safeArc(ctx, px, height * 0.74 - 78, 17, 0, Math.PI * 2); ctx.fill(); ctx.restore(); } }
        }
        if ((attacker.id === 'didi' || attacker.id === 'didiSecret') && attacker.attackType === 'shoot' && attacker.attackUntil && attacker.attackUntil > Date.now()) {
          const target = room.players[1 - attackerIndex]; if (!target) return;
          const start = (attacker.x ?? (attackerIndex === 0 ? 0.28 : 0.72)) * width;
          const end = (target.x ?? (attackerIndex === 0 ? 0.72 : 0.28)) * width;
          const progress = Math.max(0, Math.min(1, 1 - (attacker.attackUntil - Date.now()) / 380));
          const projectile = attacker.ultType === 'didi' && attacker.ultUntil && attacker.ultUntil > Date.now() ? images.current.didiUltimateProjectile : images.current.didiProjectile;
          const px = start + (end - start) * progress;
          if (projectile?.complete && projectile.naturalWidth > 0) ctx.drawImage(projectile, px - 34, height * 0.74 - 91, 68, 36);
          else { ctx.save(); ctx.fillStyle = '#fff1a8'; ctx.shadowColor = '#ffe08a'; ctx.shadowBlur = 18; ctx.beginPath(); safeArc(ctx, px, height * 0.74 - 75, 7, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
        }
        if (attacker.ultType === 'kim' && attacker.ultUntil && attacker.ultUntil > Date.now() && attacker.ultStartedAt && typeof attacker.ultStartX === 'number' && typeof attacker.ultTargetX === 'number') {
          const progress = Math.max(0, Math.min(1, (Date.now() - attacker.ultStartedAt) / (attacker.ultUntil - attacker.ultStartedAt)));
          const tankX = (attacker.ultStartX + (attacker.ultTargetX - attacker.ultStartX) * progress) * width;
          ctx.save(); ctx.font = '900 56px sans-serif'; ctx.textAlign = 'center'; ctx.shadowColor = '#ff9b55'; ctx.shadowBlur = 22; ctx.fillText('🚜', tankX, height * 0.74 - 18); ctx.restore();
        }
        if (attacker.ultType === 'gingerBomb' && attacker.ultUntil && attacker.ultUntil > Date.now() && attacker.ultStartedAt) {
          const target = room.players[1 - attackerIndex];
          if (target) {
            const progress = Math.max(0, Math.min(1, (Date.now() - attacker.ultStartedAt) / (attacker.ultUntil - attacker.ultStartedAt)));
            const tx = Math.max(48, Math.min(width - 48, (target.x ?? 0.72) * width));
            const y = -60 + progress * (height * 0.78);
            const bomb = images.current.gingerBomb;
            if (bomb?.complete && bomb.naturalWidth > 0) ctx.drawImage(bomb, tx - 42, y - 42, 84, 84);
            if (progress > 0.78) { const p = (progress - 0.78) / 0.22; ctx.save(); ctx.globalAlpha = 1 - p; ctx.fillStyle = '#ff8a24'; safeArc(ctx, tx, y, 18 + p * 105, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#fff2a6'; ctx.lineWidth = 7; safeArc(ctx, tx, y, 12 + p * 75, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
          }
        }
        if (attacker.ultType !== 'nuke' || !attacker.ultUntil || attacker.ultUntil <= Date.now()) return;
        const target = room.players[1 - attackerIndex];
        if (!target) return;
        const targetX = Math.max(48, Math.min(width - 48, (target.x ?? (attackerIndex === 0 ? 0.72 : 0.28)) * width));
        const remaining = attacker.ultUntil - Date.now();
        const progress = Math.max(0, Math.min(1, 1 - remaining / 3800));
        const pulse = Math.sin(progress * Math.PI);
        const bombY = -35 + progress * (height * 0.70);
        if (progress < 0.78) {
          ctx.save(); ctx.shadowColor = '#ff8b22'; ctx.shadowBlur = 24; ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 8;
          ctx.beginPath(); ctx.moveTo(targetX, bombY - 48); ctx.lineTo(targetX, bombY - 8); ctx.stroke();
          ctx.fillStyle = '#30343a'; ctx.strokeStyle = '#101318'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(targetX, bombY, 14, 30, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#ffcf43'; ctx.beginPath(); ctx.ellipse(targetX, bombY + 3, 5, 16, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#b7c0c5'; ctx.beginPath(); ctx.moveTo(targetX - 10, bombY - 20); ctx.lineTo(targetX - 23, bombY - 32); ctx.lineTo(targetX - 11, bombY - 7); ctx.fill();
          ctx.beginPath(); ctx.moveTo(targetX + 10, bombY - 20); ctx.lineTo(targetX + 23, bombY - 32); ctx.lineTo(targetX + 11, bombY - 7); ctx.fill(); ctx.restore();
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0.25, 1 - progress * 0.45);
        ctx.shadowColor = '#ff6a00';
        ctx.shadowBlur = 32;
        ctx.fillStyle = '#fff2a6';
        ctx.beginPath();
        safeArc(ctx, targetX, height * 0.58, 18 + pulse * 45, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff8b22';
        ctx.beginPath();
        safeArc(ctx, targetX, height * 0.48, 24 + pulse * 26, 0, Math.PI * 2);
        safeArc(ctx, targetX - 30, height * 0.51, 20 + pulse * 14, 0, Math.PI * 2);
        safeArc(ctx, targetX + 30, height * 0.51, 20 + pulse * 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffcf43';
        ctx.beginPath();
        safeArc(ctx, targetX, height * 0.43, 26 + pulse * 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = '900 15px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('☢ פצצת אטום ☢', targetX, height * 0.30);
        ctx.restore();
      });

      room.players.forEach((attacker, attackerIndex) => {
        if (attacker.ultType !== 'kamehameha' || !attacker.ultUntil || attacker.ultUntil <= Date.now()) return;
        const target = room.players[1 - attackerIndex]; if (!target) return;
        const ax = (attacker.x ?? (attackerIndex === 0 ? 0.28 : 0.72)) * width;
        const tx = (target.x ?? (attackerIndex === 0 ? 0.72 : 0.28)) * width;
        const pulse = 0.92 + Math.sin(Date.now() / 55) * 0.08;
        const beamY = height * 0.56;
        ctx.save(); ctx.lineCap = 'round'; ctx.shadowColor = '#258cff'; ctx.shadowBlur = 48;
        ctx.strokeStyle = '#064cff'; ctx.lineWidth = 54 * pulse; ctx.beginPath(); ctx.moveTo(ax, beamY); ctx.lineTo(tx, beamY); ctx.stroke();
        ctx.strokeStyle = '#35aaff'; ctx.lineWidth = 34 * pulse; ctx.shadowBlur = 34; ctx.beginPath(); ctx.moveTo(ax, beamY); ctx.lineTo(tx, beamY); ctx.stroke();
        ctx.strokeStyle = '#a8f3ff'; ctx.lineWidth = 20 * pulse; ctx.beginPath(); ctx.moveTo(ax, beamY); ctx.lineTo(tx, beamY); ctx.stroke();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(ax, beamY); ctx.lineTo(tx, beamY); ctx.stroke();
        ctx.fillStyle = '#e6fbff'; ctx.shadowColor = '#4ccaff'; ctx.shadowBlur = 36; ctx.beginPath(); safeArc(ctx, ax, beamY, 22 + pulse * 5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); safeArc(ctx, tx, beamY, 30 + pulse * 9, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#b8f5ff'; ctx.lineWidth = 5; ctx.beginPath(); safeArc(ctx, tx, beamY, 48 + pulse * 12, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = '900 18px sans-serif'; ctx.textAlign = 'center'; ctx.shadowBlur = 18; ctx.fillText('かめはめ波! KAMEHAMEHA', (ax + tx) / 2, height * 0.39); ctx.restore();
      });

      if (room.players.length === 2) {
        ctx.fillStyle = '#ffffff2c';
        ctx.font = '900 34px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('VS', width / 2, height * 0.43);
      }
      raf = requestAnimationFrame(paint);
    };
    paint();
    return () => cancelAnimationFrame(raf);
  }, [room, mode]);

  return <div className={'arenaViewport' + (mode === '3d' ? ' arena3dActive' : '')}>
    {mode === '3d' && <canvas ref={webglCanvas} className="arenaWebGL" aria-hidden="true" />}
    <canvas ref={canvas} className="arenaCanvas" aria-label={mode === '3d' ? 'זירת קרב תלת ממדית' : 'זירת קרב דו ממדית'} />
    {mode === '3d' && showFps && <div className="arenaFps" aria-live="off"><b>{fps}</b><span>FPS</span></div>}
  </div>;
}

export default function LegacyCharacterMenu({ onExit }: { onExit?: () => void } = {}) {
  const [pick, setPick] = useState<Id>(() => getSavedPick());
  // New 3D game: remember the chosen fighter so the 3D lobby uses it.
  useEffect(() => { savePick(pick); }, [pick]);
  const [nickname, setNickname] = useState(() => safeStorage.getItem('street-fight-nickname') || '');
  const [showNamePopup, setShowNamePopup] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsNickname, setSettingsNickname] = useState('');
  const [settingsTab, setSettingsTab] = useState<'general' | 'graphics'>('general');
  const [graphicsPreset, setGraphicsPreset] = useState<GraphicsPreset>(() => {
    const saved = safeStorage.getItem('street-fight-graphics-preset');
    if (saved === 'medium' || saved === 'high' || saved === 'extra-high' || saved === 'ultra-high') return saved;
    return 'medium';
  });
  const [showFps, setShowFps] = useState(() => safeStorage.getItem('street-fight-show-fps') === 'true');
  const [arenaMode, setArenaMode] = useState<'2d' | '3d'>(() => safeStorage.getItem('street-fight-arena-mode-v3') === '3d' ? '3d' : '2d');
  const [logoTapCount, setLogoTapCount] = useState(0);
  const [code, setCode] = useState('');
  const [secretCode, setSecretCode] = useState('');
  const [premiumPassUnlocked, setPremiumPassUnlocked] = useState(() => safeStorage.getItem('street-fight-premium-pass') === 'true');
  const [passClaimed, setPassClaimed] = useState<string[]>(() => parseStored(safeStorage.getItem('street-fight-pass-claimed'), []));
  const [introVideo, setIntroVideo] = useState('');
  const [upgradedForms, setUpgradedForms] = useState<Record<string, boolean>>(() => parseStored(safeStorage.getItem('street-fight-forms'), {}));
  const [bibiUnlocked, setBibiUnlocked] = useState(() => safeStorage.getItem('street-fight-bibi-unlocked') === 'true');
  const [gokuUnlocked, setGokuUnlocked] = useState(() => safeStorage.getItem('street-fight-goku-unlocked') === 'true');
  const [franklinUnlocked, setFranklinUnlocked] = useState(() => safeStorage.getItem('street-fight-franklin-unlocked') === 'true');
  const [robotWins, setRobotWins] = useState(() => Number(safeStorage.getItem('street-fight-robot-wins') || 0));
  const [robotUnlocked, setRobotUnlocked] = useState(() => safeStorage.getItem('street-fight-robot-unlocked') === 'true');
  const [quests, setQuests] = useState<QuestState>(() => loadQuestState());
  const [secretFighters, setSecretFighters] = useState<string[]>(() => parseStored(safeStorage.getItem('street-fight-secret-fighters'), []).filter((id: string) => id !== 'eladAir' && id !== 'eitanBurp'));
  const [blockedCharacters, setBlockedCharacters] = useState<string[]>(() => parseStored(safeStorage.getItem('street-fight-blocked-characters'), []));
  const [pirateTokens, setPirateTokens] = useState(() => Number(safeStorage.getItem('street-fight-pirate-tokens') || 0));
  const [chestReady, setChestReady] = useState(false);
  const [chestResult, setChestResult] = useState('');
  const [lastPlayedCharacter, setLastPlayedCharacter] = useState<Id>(() => (safeStorage.getItem('street-fight-last-character') || 'shavuta') as Id);
  const [xp, setXp] = useState(() => Number(safeStorage.getItem('street-fight-bot-xp') || 0));
  const [upgrades, setUpgrades] = useState<Record<string, { hp: number; damage: number }>>(() => parseStored(safeStorage.getItem('street-fight-upgrades'), {}));
  const [room, setRoom] = useState<Room | null>(null);
  const [playerIndex, setPlayerIndex] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [toast, setToast] = useState('');
  const [online, setOnline] = useState(false);
  const [stick, setStick] = useState({ x: 0, y: 0 });

  const [profileId, setProfileId] = useState(() => safeStorage.getItem('street-fight-profile-id') || '');
  const [profileRecoveryKey, setProfileRecoveryKey] = useState(() => safeStorage.getItem('street-fight-profile-recovery') || '');
  const [restoreProfileId, setRestoreProfileId] = useState('');
  const [restoreRecoveryKey, setRestoreRecoveryKey] = useState('');
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountMessage, setAccountMessage] = useState('');
  const [adminKey, setAdminKey] = useState('');
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [adminPlayers, setAdminPlayers] = useState<Array<{id:string;nickname:string;xp:number;pirateTokens:number;unlockedCharacters:string[];storyCompleted?:number[];updatedAt:number}>>([]);
  const [adminSearch, setAdminSearch] = useState('');
  const [adminSelectedId, setAdminSelectedId] = useState('');
  const [adminCharacterId, setAdminCharacterId] = useState('robot');
  const [adminStoryEpisode, setAdminStoryEpisode] = useState(1);
  const [adminNickname, setAdminNickname] = useState('');
  const [adminMessage, setAdminMessage] = useState('');
  const [adminBusy, setAdminBusy] = useState(false);
  const [liveClientId] = useState(() => {
    const key='street-fight-live-client-id';
    let value=safeStorage.getItem(key)||'';
    if(!/^[a-f0-9-]{36}$/i.test(value)){value=createBrowserUuid();safeStorage.setItem(key,value);}
    return value;
  });
  const [livePlayers, setLivePlayers] = useState<Array<{clientId:string;nickname:string;updatedAt:number}>>([]);
  const [liveInvites, setLiveInvites] = useState<Array<{id:string;fromId:string;toId:string;fromName:string;status:string;roomId?:string;createdAt:number}>>([]);
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveNotice, setLiveNotice] = useState('');
  const [feedbackCategory, setFeedbackCategory] = useState<'idea'|'bug'|'other'>('idea');
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [adminFeedback, setAdminFeedback] = useState<Array<{id:string;category:string;message:string;nickname:string;status:string;createdAt:number}>>([]);
  const [feedbackAdminBusy, setFeedbackAdminBusy] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const [storyCharacter, setStoryCharacter] = useState<Id>('shavuta');
  const [storyCompleted, setStoryCompleted] = useState<number[]>(() => parseStored(safeStorage.getItem('street-fight-story-2022-completed'), []));
  const [storyEpisodePending, setStoryEpisodePending] = useState(1);
  const [storyCutscene, setStoryCutscene] = useState(-1);
  const [world3DOpen, setWorld3DOpen] = useState(false);
  const [worldCredits, setWorldCredits] = useState(() => Number(safeStorage.getItem('street-fight-world-credits') ?? 140));
  const [worldOwnedItems, setWorldOwnedItems] = useState<string[]>(() => parseStored(safeStorage.getItem('street-fight-world-owned-items'), []));
  const [worldEquippedItems, setWorldEquippedItems] = useState<string[]>(() => parseStored(safeStorage.getItem('street-fight-world-equipped-items'), []));
  const worldCreditsAwardedRoom = useRef('');
  const [maintenanceEnabled, setMaintenanceEnabled] = useState(false);
  const [maintenanceReady, setMaintenanceReady] = useState(false);
  const [maintenancePanelOpen, setMaintenancePanelOpen] = useState(false);
  const [maintenanceCode, setMaintenanceCode] = useState('');
  const [maintenanceMessage, setMaintenanceMessage] = useState('');
  const [maintenanceBusy, setMaintenanceBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/maintenance', { cache: 'no-store' })
      .then(response => response.ok ? response.json() : Promise.reject(new Error('status')))
      .then(data => { if (active) { setMaintenanceEnabled(data.enabled === true); setMaintenanceReady(true); } })
      .catch(() => { if (active) setMaintenanceReady(true); });
    return () => { active = false; };
  }, []);

  async function submitMaintenanceCode(codeOverride?: string): Promise<string> {
    const submittedCode = (codeOverride ?? maintenanceCode).trim();
    if (!submittedCode || maintenanceBusy) return 'הזן קוד מנהל.';
    setMaintenanceBusy(true);
    setMaintenanceMessage('בודק את הקוד...');
    try {
      const response = await fetch('/api/maintenance', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: submittedCode, enabled: !maintenanceEnabled })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'הקוד לא אושר');
      setMaintenanceEnabled(data.enabled === true);
      setMaintenanceMessage(data.enabled ? 'מצב התחזוקה הופעל לכל השחקנים.' : 'המשחק נפתח לכולם!');
      setMaintenanceCode('');
      setMaintenancePanelOpen(false);
      return data.enabled ? 'מצב התחזוקה הופעל לכל השחקנים.' : 'המשחק נפתח לכולם!';
    } catch (error: any) {
      const message = error?.message || 'לא ניתן לעדכן כרגע.';
      setMaintenanceMessage(message);
      return message;
    } finally { setMaintenanceBusy(false); }
  }


  const pickedUpgrade = upgrades[pick] || { hp: 0, damage: 0 };
  const canUpgrade = ['shavuta', 'asif', 'daniel', 'decohen', 'franklin', 'jeffrey', 'didi', 'kim', 'gokuNormal'].includes(pick);
  const selectedAdminPlayer = adminPlayers.find(player => player.id === adminSelectedId);

  function trackQuest(key: QuestKey) {
    setQuests(previous => {
      const today = questDay();
      const thisWeek = questWeek();
      const base = previous.day === today && previous.week === thisWeek ? previous : {
        ...previous,
        day: today,
        week: thisWeek,
        daily: previous.day === today ? previous.daily : { botWins: 0, attacks: 0, ultimates: 0, guards: 0, dodges: 0 },
        weekly: previous.week === thisWeek ? previous.weekly : { botWins: 0, attacks: 0, ultimates: 0, guards: 0, dodges: 0 },
        dailyClaimed: previous.day === today ? previous.dailyClaimed : [],
        weeklyClaimed: previous.week === thisWeek ? previous.weeklyClaimed : []
      };
      const daily = { ...base.daily, [key]: base.daily[key] + 1 };
      const weekly = { ...base.weekly, [key]: base.weekly[key] + 1 };
      const dailyTargets: Record<QuestKey, number> = { botWins: 1, attacks: 10, ultimates: 1, guards: 5, dodges: 3 };
      const weeklyTargets: Record<QuestKey, number> = { botWins: 5, attacks: 50, ultimates: 5, guards: 20, dodges: 10 };
      const dailyClaimed = [...base.dailyClaimed];
      const weeklyClaimed = [...base.weeklyClaimed];
      let reward = 0;
      for (const quest of Object.keys(dailyTargets) as QuestKey[]) {
        if (daily[quest] >= dailyTargets[quest] && !dailyClaimed.includes(quest)) { dailyClaimed.push(quest); reward += 20; }
        if (weekly[quest] >= weeklyTargets[quest] && !weeklyClaimed.includes(quest)) { weeklyClaimed.push(quest); reward += 100; }
      }
      const allDailyDone = (Object.keys(dailyTargets) as QuestKey[]).every(quest => daily[quest] >= dailyTargets[quest]);
      const next = { day: today, week: thisWeek, daily: allDailyDone ? { botWins: 0, attacks: 0, ultimates: 0, guards: 0, dodges: 0 } : daily, weekly, dailyClaimed: allDailyDone ? [] : dailyClaimed, weeklyClaimed };
      safeStorage.setItem('street-fight-quests', JSON.stringify(next));
      if (reward > 0) {
        setXp(current => { const total = current + reward; safeStorage.setItem('street-fight-bot-xp', String(total)); return total; });
        setToast('🎯 השלמת משימה וקיבלת ' + reward + ' XP!');
      }
      return next;
    });
  }

  const connection = useRef<any>(null);
  const requestBusyRef = useRef(false);
  const roomRef = useRef<Room | null>(null);
  const playerIndexRef = useRef<number | null>(null);
  const actionBusy = useRef(false);
  const joystickPointer = useRef<number | null>(null);
  const joystickVector = useRef({ x: 0, y: 0 });
  const keyboardMoveKeys = useRef(new Set<string>());
  const keyboardMovementActive = useRef(false);
  const keyboardMoveTimer = useRef<number | null>(null);
  const localMovementRef = useRef<{ roomId: string; playerIndex: number; x: number; z: number; lastInputAt: number } | null>(null);
  const finalMovePending = useRef(false);
  const joystickAnimationFrame = useRef<number | null>(null);
  const lastJoystickTickAt = useRef(0);
  const lastJoystickRenderAt = useRef(0);
  const lastMoveSyncAt = useRef(0);
  const lastMoveAt = useRef(0);
  const moveBusy = useRef(false);
  const lastRemoteUltimate = useRef('');
  const lastRemoteAttack = useRef('');
  const chestClaimedRoom = useRef('');
  const xpAwardedRoom = useRef('');
  const subscriptionKey = useRef('');

  const profileReady = useRef(false);
  const profileSaveBusy = useRef(false);
  const profileSaveAgain = useRef(false);

  useEffect(() => {
    const localName = safeStorage.getItem('street-fight-nickname') || '';
    if (!profileId || !profileRecoveryKey) {
      if (!localName) setShowNamePopup(true);
      return;
    }
    let cancelled = false;
    api.post('/api/profile/load', { id: profileId, recoveryKey: profileRecoveryKey })
      .then(response => {
        if (cancelled) return;
        const profile = response?.data?.profile ?? response?.profile;
        if (profile?.data) {
          applyCloudProfile(profile.data);
          profileReady.current = true;
          setAccountMessage('הפרופיל שלך מחובר ונשמר בענן.');
          if (!String(profile.data.nickname || '').trim() && !localName) setShowNamePopup(true);
        } else if (!localName) {
          setShowNamePopup(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAccountMessage('לא הצלחנו לטעון את הענן כרגע. ההתקדמות המקומית נשארת במכשיר.');
          if (!localName) setShowNamePopup(true);
        }
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!profileId || !profileRecoveryKey || !profileReady.current) return;
    const payload = buildCloudProfile();
    const timer = window.setTimeout(async () => {
      if (profileSaveBusy.current) { profileSaveAgain.current = true; return; }
      profileSaveBusy.current = true;
      try {
        await api.post('/api/profile/save', { id: profileId, recoveryKey: profileRecoveryKey, nickname: nickname || 'Player', profile: payload });
        setAccountMessage('נשמר בענן ✓');
      } catch (error: any) {
        setAccountMessage(error?.message === 'PROFILE_SAVE_CONFLICT' ? 'הפרופיל עודכן ממכשיר אחר. טען אותו מחדש כדי למנוע דריסה.' : 'שמירת הענן נכשלה. ההתקדמות המקומית נשארה במכשיר.');
      } finally {
        profileSaveBusy.current = false;
        if (profileSaveAgain.current) {
          profileSaveAgain.current = false;
          window.setTimeout(() => {
            if (profileId && profileRecoveryKey) {
              api.post('/api/profile/save', { id: profileId, recoveryKey: profileRecoveryKey, nickname: nickname || 'Player', profile: buildCloudProfile() })
                .then(() => setAccountMessage('נשמר בענן ✓'))
                .catch(() => setAccountMessage('שמירת הענן נכשלה. ההתקדמות המקומית נשארה במכשיר.'));
            }
          }, 300);
        }
      }
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [profileId, profileRecoveryKey, nickname, pick, xp, upgrades, quests, premiumPassUnlocked, passClaimed, upgradedForms, bibiUnlocked, gokuUnlocked, franklinUnlocked, robotWins, robotUnlocked, secretFighters, blockedCharacters, pirateTokens, lastPlayedCharacter, storyCompleted, worldCredits, worldOwnedItems, worldEquippedItems]);


  const reconcileIncomingRoom = useCallback((incoming: Room): Room => {
    const anchor = localMovementRef.current;
    if (!anchor) return incoming;
    if (incoming.id !== anchor.roomId || incoming.status !== 'fighting' || incoming.arena3d !== true) {
      localMovementRef.current = null;
      return incoming;
    }
    const serverPlayer = incoming.players[anchor.playerIndex];
    if (!serverPlayer) return incoming;
    const serverX = typeof serverPlayer.x === 'number' ? serverPlayer.x : 0.5;
    const serverZ = typeof serverPlayer.z === 'number' ? serverPlayer.z : (anchor.playerIndex === 0 ? 0.72 : 0.28);
    const caughtUp = Math.hypot(serverX - anchor.x, serverZ - anchor.z) < 0.006;
    if (joystickPointer.current === null && caughtUp) {
      localMovementRef.current = null;
      return incoming;
    }
    if (joystickPointer.current === null && Date.now() - anchor.lastInputAt > 10000) {
      localMovementRef.current = null;
      return incoming;
    }
    return {
      ...incoming,
      players: incoming.players.map((player, index) => index === anchor.playerIndex
        ? { ...player, x: anchor.x, z: anchor.z, pose: joystickPointer.current !== null ? 'walk' : player.pose === 'walk' ? 'idle' : player.pose }
        : player)
    };
  }, []);

  const acceptIncomingRoom = useCallback((incoming: Room) => {
    const reconciled = reconcileIncomingRoom(incoming);
    roomRef.current = reconciled;
    setRoom(reconciled);
  }, [reconcileIncomingRoom]);

  useEffect(() => {
    roomRef.current = room ? reconcileIncomingRoom(room) : null;
  }, [room, reconcileIncomingRoom]);
  useEffect(() => { playerIndexRef.current = playerIndex; }, [playerIndex]);
  useEffect(() => () => {
    if (joystickAnimationFrame.current !== null) cancelAnimationFrame(joystickAnimationFrame.current);
  }, []);

  const subscribeCurrentRoom = useCallback(async () => {
    const socket = connection.current;
    const current = roomRef.current;
    if (!socket || !current?.id) return;
    try {
      await socket.ready;
      if (!socket.connectionId) return;
      const key = current.id + ':' + socket.connectionId;
      if (subscriptionKey.current !== key) {
        await api.post('/api/subscriptions', {
          entity_type: 'fight_room',
          entity_id: current.id,
          connection_id: socket.connectionId
        });
        subscriptionKey.current = key;
      }
      const response = await api.get('/api/rooms/' + current.id);
      const data = response?.data ?? response;
      if (data?.room && data.room.updatedAt >= (roomRef.current?.updatedAt || 0)) {
        acceptIncomingRoom(data.room);
      }
    } catch {
      subscriptionKey.current = '';
    }
  }, [acceptIncomingRoom]);

  useEffect(() => {
    const socket = ws.connect();
    connection.current = socket;
    socket.onOpen(() => {
      setOnline(true);
      void subscribeCurrentRoom();
    });
    socket.onClose(() => setOnline(false));
    socket.onError(() => setOnline(false));
    socket.onMessage((message: any) => {
      const payload = message?.payload;
      const current = roomRef.current;
      if (
        message?.type === 'entity.update' &&
        payload?.entity_type === 'fight_room' &&
        payload?.entity_id === current?.id
      ) {
        const incoming = payload.data as Room;
        if (incoming?.updatedAt && incoming.updatedAt >= (current?.updatedAt || 0)) {
          const remoteIndex = playerIndexRef.current === null ? -1 : 1 - playerIndexRef.current;
          const remote = remoteIndex >= 0 ? incoming.players?.[remoteIndex] : null;
          const attackCue = remote?.attackUntil && remote.attackUntil > Date.now() && remote.id === 'adolfDivanu' ? remote.id + ':' + remote.attackUntil : '';
          if (attackCue && attackCue !== lastRemoteAttack.current) { lastRemoteAttack.current = attackCue; try { const sound = new Audio('/resources/adolf-divanu-attack.mp3'); sound.volume = 0.9; void sound.play().catch(() => {}); } catch {} }
          const cue = remote?.ultStartedAt ? remote.id + ':' + remote.ultStartedAt : '';
          if (cue && cue !== lastRemoteUltimate.current) {
            lastRemoteUltimate.current = cue;
            const soundPath = remote?.ultType === 'adolfAtomic' ? '' : remote?.id === 'eladAir' ? 'https://app-c8q5qt.v2.appdeploy.ai/resources/elad-air-ultimate.mp3' : remote?.id === 'eitanBurp' ? 'https://app-c8q5qt.v2.appdeploy.ai/resources/eitan-kufri-ofri-ultimate.mp3' : remote?.ultType === 'jeffrey' ? '/resources/jeffrey-ultimate.mp3' : remote?.ultType === 'kim' ? '/resources/kim-ultimate.mp3' : remote?.ultType === 'gokuTransform' || remote?.ultType === 'sonGokuTransform' ? '/resources/goku-ultimate.mp3' : remote?.ultType === 'adminSpin' ? '/resources/admin-guy-ultimate.mp3' : remote?.ultType === 'pizzaWhite' ? '/resources/pizza-white-ultimate.mp3' : remote?.id === 'gingerBrown' ? '/resources/mr-ginger-brown-ultimate.mp3' : (remote?.id === 'franklin' || remote?.id === 'franklinPlus') ? '/resources/franklin-ultimate.mp3' : '';
            if (remote?.id === 'adolfDivanu' && remote?.ultType === 'adolfAtomic') { try { const first = new Audio('/resources/adolf-divanu-ultimate-1.mp3'); first.volume = 0.9; void first.play().catch(() => {}); first.onended = () => { const second = new Audio('/resources/adolf-divanu-ultimate-2.mp3'); second.volume = 0.9; void second.play().catch(() => {}); }; } catch {} }
            else if (soundPath) { try { const sound = new Audio(soundPath); sound.volume = 0.8; void sound.play().catch(() => {}); } catch {} }
          }
          acceptIncomingRoom(incoming);
        }
      }
    });
    return () => {
      const current = roomRef.current;
      if (current?.id && socket.connectionId) {
        api.post('/api/subscriptions/remove', {
          entity_type: 'fight_room',
          entity_id: current.id,
          connection_id: socket.connectionId
        }).catch(() => {});
      }
      socket.disconnect();
    };
  }, [subscribeCurrentRoom, acceptIncomingRoom]);

  useEffect(() => {
    if (!room?.id) return;
    const roomId = room.id;
    void subscribeCurrentRoom();
    return () => {
      if (connection.current?.connectionId) {
        api.post('/api/subscriptions/remove', {
          entity_type: 'fight_room',
          entity_id: roomId,
          connection_id: connection.current.connectionId
        }).catch(() => {});
      }
      subscriptionKey.current = '';
    };
  }, [room?.id, subscribeCurrentRoom]);

  useEffect(() => {
    let active=true;
    const refreshLiveLobby=async()=>{
      try {
        await api.post('/api/presence/ping',{clientId:liveClientId,nickname:nickname||'Player',character:pick,hpLevel:upgrades[pick]?.hp||0,damageLevel:upgrades[pick]?.damage||0,worldGear:worldEquippedItems,inMatch:!!room});
        if(!active)return;
        if(!room){
          const [playersResponse,inboxResponse]=await Promise.all([api.post('/api/presence/list',{}),api.post('/api/invites/inbox',{clientId:liveClientId})]);
          if(!active)return;
          const playersData=playersResponse?.data??playersResponse;const inboxData=inboxResponse?.data??inboxResponse;
          setLivePlayers(Array.isArray(playersData?.players)?playersData.players.filter((p:any)=>p.clientId!==liveClientId):[]);
          const invites=Array.isArray(inboxData?.invites)?inboxData.invites:[];setLiveInvites(invites);
          const accepted=invites.find((item:any)=>item.fromId===liveClientId&&item.status==='accepted'&&item.roomId);
          if(accepted?.roomId){const roomResponse=await api.get('/api/rooms/'+accepted.roomId);const roomData=roomResponse?.data??roomResponse;if(roomData?.room){roomRef.current=roomData.room;setRoom(roomData.room);setPlayerIndex(0);setLiveNotice('ההזמנה התקבלה! הקרב מתחיל.');}}
        } else {setLivePlayers([]);setLiveInvites([]);}
      } catch (error: any) {
        if (active) setLiveNotice('בעיה בחיבור לשירותי האונליין: ' + (error?.message || 'לא ניתן להגיע לשרת כרגע.'));
      }
    };
    void refreshLiveLobby();
    const timer=window.setInterval(()=>void refreshLiveLobby(),8000);
    return ()=>{active=false;window.clearInterval(timer);};
  },[liveClientId,nickname,pick,upgrades,room?.id]);

  const me = room && playerIndex !== null ? room.players[playerIndex] : null;
  const opponent = room && playerIndex !== null ? room.players[1 - playerIndex] : null;
  const selected = me ? characters.find(item => item.id === me.id) : null;
  const lemonActive = !!me?.lemonUntil && me.lemonUntil > Date.now();
  useEffect(() => {
    if (!room || room.status !== 'fighting') return;
    const ids = room.players.map(p => p.id);
    if (ids.includes('bibi') && ids.includes('kim')) setIntroVideo('/resources/bibi-vs-kim-intro.mp4');
    else if (ids.includes('gingerBrown')) setIntroVideo('/resources/mr-ginger-brown-intro.mp4');
    if (ids.includes('adolfDivanu')) { try { const sound = new Audio('/resources/adolf-divanu-intro.mp3'); sound.volume = 0.9; void sound.play().catch(() => {}); } catch {} }
  }, [room?.id, room?.status]);

  useEffect(() => {
    if (!room || room.status !== 'finished' || playerIndex === null || !me || room.winner !== me.name) return;
    if (chestClaimedRoom.current === room.id) return;
    const eligible = room.mode !== 'worldBot' && (room.mode === 'boss' || ['shavuta', 'asif', 'daniel', 'decohen', 'jeffrey', 'didi', 'kim'].includes(me.id));
    if (eligible) { chestClaimedRoom.current = room.id; setChestReady(true); }
  }, [room?.id, room?.status, room?.winner, playerIndex, me?.id, me?.name]);

  useEffect(() => {
    if (!room || (room.mode !== 'bot' && room.mode !== 'boss') || room.status !== 'finished' || playerIndex !== 0 || !me || room.winner !== me.name || !room.rewardXp) return;
    if (xpAwardedRoom.current === room.id) return;
    xpAwardedRoom.current = room.id;
    const next = xp + room.rewardXp;
    setXp(next);
    safeStorage.setItem('street-fight-bot-xp', String(next));
    if (room.mode === 'bot') {
      const wins = robotWins + 1;
      setRobotWins(wins);
      safeStorage.setItem('street-fight-robot-wins', String(wins));
      if (wins >= 50 && !robotUnlocked) {
      setRobotUnlocked(true);
      safeStorage.setItem('street-fight-robot-unlocked', 'true');
        setToast('🤖 ניצחת 50 בוטים! הרובוט הסודי נפתח!');
      } else {
        setToast('🏅 ניצחת את הבוט וקיבלת ' + room.rewardXp + ' XP!');
      }
      trackQuest('botWins');
    } else {
      setToast('☠️ ניצחת את הבוס וקיבלת ' + room.rewardXp + ' XP!');
    }
  }, [room?.id, room?.mode, room?.status, room?.winner, room?.rewardXp, playerIndex, me?.name, xp]);
  useEffect(() => {
    if (!room || room.mode !== 'worldBot' || room.status !== 'finished' || playerIndex !== 0 || !me || room.winner !== me.name || !room.rewardCredits) return;
    if (worldCreditsAwardedRoom.current === room.id) return;
    worldCreditsAwardedRoom.current = room.id;
    const total = worldCredits + room.rewardCredits;
    setWorldCredits(total);
    safeStorage.setItem('street-fight-world-credits', String(total));
    setToast('◈ ניצחת בזירת 3D וקיבלת ' + room.rewardCredits + ' Neon Credits!');
  }, [room?.id, room?.mode, room?.status, room?.winner, room?.rewardCredits, playerIndex, me?.name, worldCredits]);

  useEffect(() => {
    if (!room || (room.mode !== 'bot' && room.mode !== 'boss' && room.mode !== 'story' && room.mode !== 'worldBot') || room.status !== 'fighting' || playerIndex !== 0) return;
    const timer = window.setInterval(() => {
      if (actionBusy.current) return;
      void api.post('/api/rooms/action', { room_id: room.id, player_index: 0, action: 'bot_tick' })
        .then(response => {
          const data = response?.data ?? response;
          if (data?.room && data.room.updatedAt >= (roomRef.current?.updatedAt || 0)) {
            acceptIncomingRoom(data.room);
          }
        }).catch(() => {});
    }, 450);
    return () => window.clearInterval(timer);
  }, [room?.id, room?.mode, room?.status, playerIndex, acceptIncomingRoom]);

  function upgradeSelected(stat: 'hp' | 'damage') {
    const baseId = pick.endsWith('Secret') ? pick.slice(0, -6) : pick;
    if (!['shavuta', 'asif', 'daniel', 'decohen', 'franklin', 'jeffrey', 'didi', 'kim', 'gokuNormal'].includes(baseId)) return;
    const current = upgrades[baseId] || { hp: 0, damage: 0 };
    if (current[stat] >= 5 || xp < 50) return;
    const nextUpgrades = { ...upgrades, [baseId]: { ...current, [stat]: current[stat] + 1 } };
    setUpgrades(nextUpgrades);
    safeStorage.setItem('street-fight-upgrades', JSON.stringify(nextUpgrades));
    const nextXp = xp - 50;
    setXp(nextXp);
    safeStorage.setItem('street-fight-bot-xp', String(nextXp));
    setToast(stat === 'hp' ? '❤️ שדרוג חיים נשמר!' : '⚔️ שדרוג נזק נשמר!');
  }

  function openVictoryChest() {
    if (!chestReady) return;
    setChestReady(false);
    setChestResult('תיבת הניצחון ריקה. Pirate Tokens כבר לא נופלים בחינם מקרבות.');
  }

  function unlockLastSecret() {
    const eligible = ['shavuta', 'asif', 'daniel', 'decohen', 'jeffrey', 'didi', 'kim'];
    if (pirateTokens < 1 || !eligible.includes(lastPlayedCharacter)) return;
    const secretId = lastPlayedCharacter + 'Secret';
    if (secretFighters.includes(secretId)) { setChestResult('כבר פתחת את הגרסה הסודית של הדמות הזאת.'); return; }
    const next = [...secretFighters, secretId]; setSecretFighters(next); safeStorage.setItem('street-fight-secret-fighters', JSON.stringify(next));
    const remaining = pirateTokens - 1; setPirateTokens(remaining); safeStorage.setItem('street-fight-pirate-tokens', String(remaining));
    setChestResult('✨ פתחת את הגרסה הסודית של ' + (characters.find(c => c.id === lastPlayedCharacter)?.name || '') + '! היא חזקה פי 3.');
  }


  function buildCloudProfile(nameOverride = nickname) {
    return {
      version: 1, nickname: nameOverride, pick, xp, upgrades, quests, premiumPassUnlocked, passClaimed,
      upgradedForms, bibiUnlocked, gokuUnlocked, franklinUnlocked, robotWins, robotUnlocked,
      secretFighters, blockedCharacters, pirateTokens, lastPlayedCharacter, storyCompleted,
      worldCredits, worldOwnedItems, worldEquippedItems
    };
  }

  function applyCloudProfile(value: any) {
    const data = value && typeof value === 'object' ? value : {};
    const safeNumber = (v: unknown) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(0, Math.min(100000000, Math.floor(n))) : 0;
    };
    const safeStrings = (v: unknown) => Array.isArray(v) ? v.filter((item): item is string => typeof item === 'string').slice(0, 200) : [];
    const safeUpgrades: Record<string, { hp: number; damage: number }> = {};
    if (data.upgrades && typeof data.upgrades === 'object' && !Array.isArray(data.upgrades)) {
      for (const [id, stats] of Object.entries(data.upgrades as Record<string, any>)) {
        if (stats && typeof stats === 'object') safeUpgrades[id] = { hp: Math.min(5, safeNumber(stats.hp)), damage: Math.min(5, safeNumber(stats.damage)) };
      }
    }
    const fresh = emptyQuestState();
    const incomingQuests = data.quests && typeof data.quests === 'object' ? data.quests : {};
    const daily = incomingQuests.daily && typeof incomingQuests.daily === 'object' ? incomingQuests.daily : {};
    const weekly = incomingQuests.weekly && typeof incomingQuests.weekly === 'object' ? incomingQuests.weekly : {};
    const safeQuests: QuestState = {
      day: typeof incomingQuests.day === 'string' ? incomingQuests.day : fresh.day,
      week: typeof incomingQuests.week === 'string' ? incomingQuests.week : fresh.week,
      daily: { ...fresh.daily, ...daily },
      weekly: { ...fresh.weekly, ...weekly },
      dailyClaimed: safeStrings(incomingQuests.dailyClaimed),
      weeklyClaimed: safeStrings(incomingQuests.weeklyClaimed)
    };
    const savedLast = characters.some(character => character.id === data.lastPlayedCharacter) ? data.lastPlayedCharacter as Id : 'shavuta';
    const savedPick = characters.some(character => character.id === data.pick) ? data.pick as Id : savedLast;
    const savedPremium = data.premiumPassUnlocked === true;
    const savedPassClaims = safeStrings(data.passClaimed);
    const savedForms = data.upgradedForms && typeof data.upgradedForms === 'object' && !Array.isArray(data.upgradedForms) ? data.upgradedForms : {};
    const savedBibi = data.bibiUnlocked === true;
    const savedGoku = data.gokuUnlocked === true;
    const savedFranklin = data.franklinUnlocked === true;
    const savedRobotWins = safeNumber(data.robotWins);
    const savedRobot = data.robotUnlocked === true || savedRobotWins >= 50;
    const savedSecrets = safeStrings(data.secretFighters);
    const savedStoryCompleted = Array.isArray(data.storyCompleted) ? [...new Set(data.storyCompleted.filter((n: unknown): n is number => Number.isInteger(n) && Number(n) >= 1 && Number(n) <= 10))].sort((a,b)=>a-b) : [];
    const savedBlockedCharacters = safeStrings(data.blockedCharacters);
    const savedTokens = safeNumber(data.pirateTokens);
    const savedWorldCredits = data.worldCredits === undefined ? Math.max(0, Number(safeStorage.getItem('street-fight-world-credits') ?? 140) || 0) : safeNumber(data.worldCredits);
    const savedWorldOwned = Array.isArray(data.worldOwnedItems) ? safeStrings(data.worldOwnedItems) : parseStored(safeStorage.getItem('street-fight-world-owned-items'), [] as string[]);
    const savedWorldEquipped = Array.isArray(data.worldEquippedItems) ? safeStrings(data.worldEquippedItems) : parseStored(safeStorage.getItem('street-fight-world-equipped-items'), [] as string[]);
    const savedXp = safeNumber(data.xp);
    const savedNickname = typeof data.nickname === 'string' ? data.nickname.slice(0, 20) : '';

    setNickname(savedNickname);
    safeStorage.setItem('street-fight-nickname', savedNickname);
    if (savedNickname) setShowNamePopup(false);
    setPick(savedPick); setXp(savedXp); setUpgrades(safeUpgrades); setQuests(safeQuests);
    setPremiumPassUnlocked(savedPremium); setPassClaimed(savedPassClaims); setUpgradedForms(savedForms);
    setBibiUnlocked(savedBibi); setGokuUnlocked(savedGoku); setFranklinUnlocked(savedFranklin);
    setRobotWins(savedRobotWins); setRobotUnlocked(savedRobot); setSecretFighters(savedSecrets);
    setPirateTokens(savedTokens); setLastPlayedCharacter(savedLast); setBlockedCharacters(savedBlockedCharacters); setStoryCompleted(savedStoryCompleted);
    setWorldCredits(savedWorldCredits); setWorldOwnedItems(savedWorldOwned); setWorldEquippedItems(savedWorldEquipped);

    safeStorage.setItem('street-fight-bot-xp', String(savedXp));
    safeStorage.setItem('street-fight-upgrades', JSON.stringify(safeUpgrades));
    safeStorage.setItem('street-fight-quests', JSON.stringify(safeQuests));
    safeStorage.setItem('street-fight-premium-pass', savedPremium ? 'true' : 'false');
    safeStorage.setItem('street-fight-pass-claimed', JSON.stringify(savedPassClaims));
    safeStorage.setItem('street-fight-forms', JSON.stringify(savedForms));
    safeStorage.setItem('street-fight-bibi-unlocked', savedBibi ? 'true' : 'false');
    safeStorage.setItem('street-fight-goku-unlocked', savedGoku ? 'true' : 'false');
    safeStorage.setItem('street-fight-franklin-unlocked', savedFranklin ? 'true' : 'false');
    safeStorage.setItem('street-fight-robot-wins', String(savedRobotWins));
    safeStorage.setItem('street-fight-robot-unlocked', savedRobot ? 'true' : 'false');
    safeStorage.setItem('street-fight-secret-fighters', JSON.stringify(savedSecrets));
    safeStorage.setItem('street-fight-blocked-characters', JSON.stringify(savedBlockedCharacters));
    safeStorage.setItem('street-fight-pirate-tokens', String(savedTokens));
    safeStorage.setItem('street-fight-story-2022-completed', JSON.stringify(savedStoryCompleted));
    safeStorage.setItem('street-fight-last-character', savedLast);
    safeStorage.setItem('street-fight-world-credits', String(savedWorldCredits));
    safeStorage.setItem('street-fight-world-owned-items', JSON.stringify(savedWorldOwned));
    safeStorage.setItem('street-fight-world-equipped-items', JSON.stringify(savedWorldEquipped));
  }

  async function createPlayerProfile() {
    if (accountBusy) return;
    setAccountBusy(true); setAccountMessage('');
    try {
      const id = createBrowserUuid();
      if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
        throw new Error('This browser cannot securely create a recovery code. Open the game in an updated Chrome browser.');
      }
      const random = crypto.getRandomValues(new Uint8Array(32));
      const recoveryKey = Array.from(random, byte => byte.toString(16).padStart(2, '0')).join('');
      await api.post('/api/profile/create', { id, nickname: nickname || 'Player', recoveryKey, profile: buildCloudProfile() });
      const savedId = safeStorage.setItem('street-fight-profile-id', id);
      const savedKey = safeStorage.setItem('street-fight-profile-recovery', recoveryKey);
      setProfileId(id); setProfileRecoveryKey(recoveryKey);
      profileReady.current = true;
      setAccountMessage(savedId && savedKey
        ? 'החשבון נוצר וההתקדמות נשמרת בענן. שמור את קוד השחזור במקום בטוח!'
        : 'החשבון נוצר, אבל הדפדפן חוסם שמירה במכשיר. העתק עכשיו את מזהה החשבון וקוד השחזור ושמור אותם במקום פרטי.');
    } catch (error: any) {
      setAccountMessage(error?.message || 'לא הצלחנו ליצור חשבון. נסה שוב.');
    } finally { setAccountBusy(false); }
  }

  async function restorePlayerProfile() {
    if (accountBusy) return;
    setAccountBusy(true); setAccountMessage('');
    try {
      const id = restoreProfileId.trim();
      const recoveryKey = restoreRecoveryKey.trim();
      const response = await api.post('/api/profile/load', { id, recoveryKey });
      const profile = response?.data?.profile ?? response?.profile;
      if (!profile?.data) throw new Error('לא נמצא פרופיל תקין.');
      applyCloudProfile(profile.data);
      safeStorage.setItem('street-fight-profile-id', id);
      safeStorage.setItem('street-fight-profile-recovery', recoveryKey);
      setProfileId(id); setProfileRecoveryKey(recoveryKey);
      profileReady.current = true;
      setAccountMessage('הפרופיל נטען בהצלחה! ההתקדמות תישמר אוטומטית.');
      setRestoreProfileId(''); setRestoreRecoveryKey('');
    } catch (error: any) {
      setAccountMessage(error?.message || 'לא הצלחנו לטעון את הפרופיל. בדוק את המזהה וקוד השחזור.');
    } finally { setAccountBusy(false); }
  }

  async function saveSettingsNickname() {
    const cleaned = settingsNickname.trim().replace(/\s+/g, ' ').slice(0, 20);
    if (cleaned.length < 2) { setToast('השם חייב להכיל לפחות 2 תווים.'); return; }
    setNickname(cleaned);
    safeStorage.setItem('street-fight-nickname', cleaned);
    if (profileId && profileRecoveryKey && profileReady.current) {
      try {
        await api.post('/api/profile/save', { id: profileId, recoveryKey: profileRecoveryKey, nickname: cleaned, profile: buildCloudProfile(cleaned) });
        setAccountMessage('הכינוי עודכן ונשמר בענן ✓');
      } catch { setAccountMessage('הכינוי עודכן במכשיר, אך שמירת הענן נכשלה.'); }
    } else {
      setAccountMessage('הכינוי עודכן במכשיר הזה.');
    }
    setShowSettings(false);
    setToast('הכינוי עודכן בהצלחה!');
  }

  async function submitFeedback() {
    const message = feedbackText.trim();
    if (message.length < 5 || feedbackBusy) return;
    setFeedbackBusy(true); setFeedbackMessage('');
    try {
      await api.post('/api/feedback/submit', {
        category: feedbackCategory,
        message,
        nickname: nickname || 'Guest',
        playerId: profileId || ''
      });
      setFeedbackText('');
      setFeedbackMessage('נשלח בהצלחה! תודה שעזרת לשפר את מכות רחוב ❤️');
    } catch (error: any) {
      setFeedbackMessage(error?.message || 'שליחת המשוב נכשלה. נסה שוב.');
    } finally { setFeedbackBusy(false); }
  }

  async function loadAdminFeedback() {
    if (!adminKey || feedbackAdminBusy) return;
    setFeedbackAdminBusy(true);
    try {
      const response = await api.post('/api/admin/feedback/list', { adminKey });
      const data = response?.data ?? response;
      setAdminFeedback(Array.isArray(data?.feedback) ? data.feedback : []);
    } catch (error: any) {
      setAdminMessage(error?.message || 'טעינת המשובים נכשלה.');
    } finally { setFeedbackAdminBusy(false); }
  }

  async function setFeedbackReviewed(item: {id:string;status:string}) {
    if (feedbackAdminBusy) return;
    setFeedbackAdminBusy(true);
    try {
      await api.post('/api/admin/feedback/status', { adminKey, id: item.id, status: item.status === 'reviewed' ? 'new' : 'reviewed' });
      const response = await api.post('/api/admin/feedback/list', { adminKey });
      const data = response?.data ?? response;
      setAdminFeedback(Array.isArray(data?.feedback) ? data.feedback : []);
    } catch (error: any) {
      setAdminMessage(error?.message || 'עדכון המשוב נכשל.');
    } finally { setFeedbackAdminBusy(false); }
  }

  async function loadAdminPlayers(key = adminKey, search = adminSearch) {
    setAdminBusy(true); setAdminMessage('');
    try {
      const response = await api.post('/api/admin/players', { adminKey: key, search });
      const data = response?.data ?? response;
      const players = Array.isArray(data?.players) ? data.players : [];
      setAdminPlayers(players); setAdminUnlocked(true);
      void loadAdminFeedback();
      if (!adminSelectedId && players[0]?.id) { setAdminSelectedId(players[0].id); setAdminNickname(players[0].nickname); }
      setAdminMessage('נטענו ' + players.length + ' חשבונות.');
    } catch (error: any) {
      setAdminUnlocked(false);
      setAdminMessage(error?.message === 'ADMIN_AUTH_REQUIRED' ? 'סיסמת מנהל שגויה או שעדיין לא הוגדרה בשרת.' : (error?.message || 'טעינת רשימת השחקנים נכשלה.'));
    } finally { setAdminBusy(false); }
  }

  async function adminUpdate(action: string, extra: Record<string, unknown> = {}) {
    if (!adminSelectedId || adminBusy) return;
    if (action === 'reset' && !window.confirm('לאפס את כל ההתקדמות והדמויות המיוחדות של השחקן הזה?')) return;
    setAdminBusy(true); setAdminMessage('');
    try {
      await api.post('/api/admin/player/update', { adminKey, id: adminSelectedId, action, ...extra });
      await loadAdminPlayers(adminKey, adminSearch);
      setAdminMessage('השינוי נשמר בהצלחה.');
    } catch (error: any) {
      setAdminMessage(error?.message || 'לא הצלחנו לשמור את השינוי.');
      setAdminBusy(false);
    }
  }

  function chooseArenaMode(mode: '2d' | '3d') {
    setArenaMode(mode);
    safeStorage.setItem('street-fight-arena-mode-v3', mode);
  }

  function confirmPlayerName() {
    const cleaned = nickname.trim().replace(/\s+/g, ' ').slice(0, 20);
    if (cleaned.length < 2) {
      setAccountMessage('השם צריך להכיל לפחות 2 תווים.');
      return;
    }
    setNickname(cleaned);
    safeStorage.setItem('street-fight-nickname', cleaned);
    setShowNamePopup(false);
    setAccountMessage('');
    if (profileId && profileRecoveryKey && profileReady.current) {
      void api.post('/api/profile/save', {
        id: profileId,
        recoveryKey: profileRecoveryKey,
        nickname: cleaned,
        profile: buildCloudProfile(cleaned)
      }).then(() => setAccountMessage('השם וההתקדמות נשמרו בענן ✓'))
        .catch(() => setAccountMessage('השם נשמר במכשיר. שמירת הענן תנסה שוב בהמשך.'));
    }
  }

  async function copyProfileCredentials() {
    try {
      await navigator.clipboard.writeText('Player ID: ' + profileId + '\\nRecovery code: ' + profileRecoveryKey);
      setAccountMessage('מזהה החשבון וקוד השחזור הועתקו. שמור אותם במקום פרטי!');
    } catch {
      setAccountMessage('העתקה לא זמינה בדפדפן הזה. מזהה: ' + profileId + ' | קוד שחזור: ' + profileRecoveryKey);
    }
  }

  async function request(path: string, body: any) {
    // React state updates are asynchronous; this ref blocks two rapid taps from
    // sending duplicate create/join requests before the button becomes disabled.
    if (requestBusyRef.current) return null;
    requestBusyRef.current = true;
    setBusy(true);
    setErrorMessage('');
    try {
      const response = await api.post(path, body);
      return response?.data ?? response;
    } catch (error: any) {
      setErrorMessage(error?.message || 'משהו השתבש. נסו שוב.');
      return null;
    } finally {
      requestBusyRef.current = false;
      setBusy(false);
    }
  }

  async function inviteLivePlayer(targetId:string) {
    if(liveBusy)return;setLiveBusy(true);setLiveNotice('');
    try{await api.post('/api/invites/send',{fromId:liveClientId,toId:targetId,nickname:nickname||'Player',character:pick,hpLevel:upgrades[pick]?.hp||0,damageLevel:upgrades[pick]?.damage||0,worldGear:worldEquippedItems});setLiveNotice('ההזמנה נשלחה! נחכה לתשובה.');}
    catch(error:any){setLiveNotice(error?.message||'לא הצלחנו לשלוח הזמנה.');}finally{setLiveBusy(false);}
  }
  async function respondToLiveInvite(inviteId:string,accept:boolean) {
    if(liveBusy)return;setLiveBusy(true);setLiveNotice('');
    try{const response=await api.post('/api/invites/respond',{clientId:liveClientId,inviteId,accept,nickname:nickname||'Player',character:pick,hpLevel:upgrades[pick]?.hp||0,damageLevel:upgrades[pick]?.damage||0,worldGear:worldEquippedItems});const data=response?.data??response;
      if(data?.room){roomRef.current=data.room;setRoom(data.room);setPlayerIndex(data.playerIndex??1);}
      setLiveNotice(accept?'ההזמנה התקבלה! נכנסים לקרב.':'ההזמנה נדחתה.');
      const inbox=await api.post('/api/invites/inbox',{clientId:liveClientId});const inboxData=inbox?.data??inbox;setLiveInvites(Array.isArray(inboxData?.invites)?inboxData.invites:[]);
    }catch(error:any){setLiveNotice(error?.message||'לא הצלחנו לעדכן את ההזמנה.');}finally{setLiveBusy(false);}
  }

  async function createRoom(arena3d = false) {
    safeStorage.setItem('street-fight-last-character', pick); setLastPlayedCharacter(pick);
    const upgrade = upgrades[pick] || { hp: 0, damage: 0 };
    const response = await request('/api/rooms', {
      character: pick,
      nickname: nickname || 'שחקן 1',
      hpLevel: upgrade.hp,
      damageLevel: upgrade.damage,
      worldGear: worldEquippedItems,
      arena3d
    });
    if (response?.room) {
      setRoom(response.room);
      setPlayerIndex(0);
      setCode(response.room.id);
      if (arena3d) { setWorld3DOpen(false); setArenaMode('3d'); }
    }
  }

  async function joinRoom(arena3d = false, codeOverride?: string) {
    safeStorage.setItem('street-fight-last-character', pick); setLastPlayedCharacter(pick);
    const upgrade = upgrades[pick] || { hp: 0, damage: 0 };
    const response = await request('/api/rooms/join', {
      room_id: (codeOverride || code).toUpperCase(),
      character: pick,
      nickname: nickname || 'שחקן 2',
      hpLevel: upgrade.hp,
      damageLevel: upgrade.damage,
      worldGear: worldEquippedItems,
      arena3d
    });
    if (response?.room) {
      setRoom(response.room);
      setPlayerIndex(1);
      if (arena3d) { setWorld3DOpen(false); setArenaMode('3d'); }
    }
  }

  async function startBotBattle() {
    safeStorage.setItem('street-fight-last-character', pick); setLastPlayedCharacter(pick);
    const upgrade = upgrades[pick] || { hp: 0, damage: 0 };
    const response = await request('/api/rooms/bot', {
      character: pick,
      nickname: nickname || 'שחקן 1',
      hpLevel: upgrade.hp,
      damageLevel: upgrade.damage,
      worldGear: worldEquippedItems
    });
    if (response?.room) {
      roomRef.current = response.room;
      setRoom(response.room);
      setPlayerIndex(0);
    }
  }

  async function startWorldBot(character: string, opponent: string, difficulty: 'easy' | 'normal' | 'hard') {
    const fighterId = character as Id;
    safeStorage.setItem('street-fight-last-character', fighterId);
    setLastPlayedCharacter(fighterId);
    setPick(fighterId);
    const upgrade = upgrades[fighterId] || { hp: 0, damage: 0 };
    const response = await request('/api/rooms/3d-bot', {
      character: fighterId, nickname: nickname || 'Player', hpLevel: upgrade.hp, damageLevel: upgrade.damage,
      worldGear: worldEquippedItems, opponent, difficulty
    });
    if (response?.room) {
      roomRef.current = response.room; setRoom(response.room); setPlayerIndex(0);
      setWorld3DOpen(false); setArenaMode('3d');
    }
  }

  function buyWorldItem(item: WorldShopItem) {
    if (worldOwnedItems.includes(item.id) || worldCredits < item.price) return;
    const nextCredits = worldCredits - item.price;
    const nextOwned = [...worldOwnedItems, item.id];
    setWorldCredits(nextCredits); setWorldOwnedItems(nextOwned);
    safeStorage.setItem('street-fight-world-credits', String(nextCredits));
    safeStorage.setItem('street-fight-world-owned-items', JSON.stringify(nextOwned));
    setToast('רכשת את ' + item.name + ' ב־Neon Credits ◈');
  }

  function equipWorldItem(item: WorldShopItem) {
    if (!worldOwnedItems.includes(item.id)) return;
    const next = [...worldEquippedItems.filter(id => worldShopCatalog.find(entry => entry.id === id)?.slot !== item.slot), item.id].slice(-3);
    setWorldEquippedItems(next);
    safeStorage.setItem('street-fight-world-equipped-items', JSON.stringify(next));
    setToast('ציידת את ' + item.name + ' ✓');
  }

  async function startStoryEpisode(episode: number) {
    const upgrade=upgrades[storyCharacter]||{hp:0,damage:0};
    const response=await request('/api/rooms/story',{character:storyCharacter,nickname:nickname||'חבר צוות',hpLevel:upgrade.hp,damageLevel:upgrade.damage,worldGear:worldEquippedItems,episode});
    if(response?.room){roomRef.current=response.room;setRoom(response.room);setPlayerIndex(0);setStoryOpen(false);setStoryCutscene(-1);}
  }
  function finishStoryEpisode() {
    if(room?.mode==='story'&&room.status==='finished'&&room.winner===room.players[0]?.name){
      const episode=room.storyEpisode||1;const next=[...new Set([...storyCompleted,episode])].sort((a,b)=>a-b);
      setStoryCompleted(next);safeStorage.setItem('street-fight-story-2022-completed',JSON.stringify(next));setToast('⭐ פרק '+episode+' הושלם! הפרק הבא נפתח.');
    }
    setRoom(null);roomRef.current=null;setPlayerIndex(null);setStoryOpen(true);setStoryCutscene(room?.mode==='story'&&room.status==='finished'&&room.winner===room.players[0]?.name&&(room.storyEpisode||1)===10?4:-1);
  }

  async function startBossBattle() {
    safeStorage.setItem('street-fight-last-character', pick); setLastPlayedCharacter(pick);
    const upgrade = upgrades[pick] || { hp: 0, damage: 0 };
    const response = await request('/api/rooms/boss', {
      character: pick,
      nickname: nickname || 'שחקן 1',
      hpLevel: upgrade.hp,
      damageLevel: upgrade.damage,
      worldGear: worldEquippedItems
    });
    if (response?.room) {
      roomRef.current = response.room;
      setRoom(response.room);
      setPlayerIndex(0);
    }
  }

  const action = useCallback(async (actionName: string, extra: Record<string, unknown> = {}) => {
    const current = roomRef.current;
    const index = playerIndexRef.current;
    if (!current || index === null || actionBusy.current) return;
    actionBusy.current = true;
    try {
      const actionBody = { room_id: current.id, player_index: index, action: actionName, ...extra };
      let response: any;
      for (let attempt = 0; attempt < 3; attempt++) {
        try { response = await api.post('/api/rooms/action', actionBody); break; }
        catch (error: any) { if (!(error?.message || '').includes('ROOM_CONFLICT') || attempt === 2) throw error; await new Promise(resolve => setTimeout(resolve, 55 * (attempt + 1))); }
      }
      const data = response?.data ?? response;
      if (['attack', 'kick', 'shoot'].includes(actionName) && current.players[index]?.id === 'adolfDivanu') { try { const sound = new Audio('/resources/adolf-divanu-attack.mp3'); sound.volume = 0.9; void sound.play().catch(() => {}); } catch {} }
      if (actionName === 'ultimate' && current.players[index]?.id === 'adolfDivanu') { try { const first = new Audio('/resources/adolf-divanu-ultimate-1.mp3'); first.volume = 0.9; void first.play().catch(() => {}); first.onended = () => { const second = new Audio('/resources/adolf-divanu-ultimate-2.mp3'); second.volume = 0.9; void second.play().catch(() => {}); }; } catch {} }
      if (actionName === 'ultimate' && current.players[index]?.id === 'gingerBrown') { try { const sound = new Audio('/resources/mr-ginger-brown-ultimate.mp3'); sound.volume = 0.9; void sound.play().catch(() => {}); } catch {} }
      if (actionName === 'ultimate' && current.players[index]?.id === 'pizzaWhite') { try { const sound = new Audio('/resources/pizza-white-ultimate.mp3'); sound.volume = 0.9; void sound.play().catch(() => {}); } catch {} }
      if (actionName === 'ultimate' && current.players[index]?.id === 'eladAir') { try { const sound = new Audio('https://app-c8q5qt.v2.appdeploy.ai/resources/elad-air-ultimate.mp3'); sound.volume = 0.9; void sound.play().catch(() => {}); } catch {} }
      if (actionName === 'ultimate' && current.players[index]?.id === 'eitanBurp') { try { const sound = new Audio('https://app-c8q5qt.v2.appdeploy.ai/resources/eitan-kufri-ofri-ultimate.mp3'); sound.volume = 0.9; void sound.play().catch(() => {}); } catch {} }
      if (data?.room) {
        acceptIncomingRoom(data.room);
        if (actionName === 'attack' || actionName === 'kick' || actionName === 'shoot') trackQuest('attacks');
        if (actionName === 'ultimate') trackQuest('ultimates');
        if (actionName === 'guard') trackQuest('guards');
        if (actionName === 'dodge') trackQuest('dodges');
      }
    } catch (error: any) {
      const message = error?.message || '';
      const expectedLemonBlock = message.includes('לימון חסין');
      if (!expectedLemonBlock) setErrorMessage(message || 'הפעולה נכשלה');
    } finally {
      actionBusy.current = false;
    }
  }, [acceptIncomingRoom]);

  function tickJoystickMovement(timestamp: number) {
    if (joystickPointer.current === null && !keyboardMovementActive.current) {
      joystickAnimationFrame.current = null;
      return;
    }

    const current = roomRef.current;
    const index = playerIndexRef.current;
    const fighter = current && index !== null ? current.players[index] : null;
    if (!current || !fighter || !current.arena3d || current.status !== 'fighting') {
      joystickAnimationFrame.current = null;
      return;
    }

    const elapsed = lastJoystickTickAt.current > 0
      ? Math.min(0.06, Math.max(0, (timestamp - lastJoystickTickAt.current) / 1000))
      : 0.016;
    lastJoystickTickAt.current = timestamp;

    const input = joystickVector.current;
    if (Math.hypot(input.x, input.y) > 0.12 && elapsed > 0) {
      const playerX = typeof fighter.x === 'number' ? fighter.x : (index === 0 ? 0.28 : 0.72);
      const playerZ = typeof fighter.z === 'number' ? fighter.z : (index === 0 ? 0.72 : 0.28);

      // The camera stays aligned to the arena for the entire round, so the controls
      // never rotate or reverse when the opponent moves around.
      const forwardX = 0;
      const forwardZ = index === 0 ? -1 : 1;
      const rightX = -forwardZ;
      const rightZ = forwardX;
      let moveX = rightX * input.x - forwardX * input.y;
      let moveZ = rightZ * input.x - forwardZ * input.y;
      const moveLength = Math.hypot(moveX, moveZ);
      if (moveLength > 1) {
        moveX /= moveLength;
        moveZ /= moveLength;
      }

      const speedPerSecond = fighter.id === 'daniel' || fighter.id === 'danielSecret'
        ? 0.45
        : fighter.id === 'kim' || fighter.id === 'kimSecret' ? 0.38 : 0.36;
      const step = speedPerSecond * elapsed;
      const nextX = Math.max(0.08, Math.min(0.92, playerX + moveX * step));
      const nextZ = Math.max(0.08, Math.min(0.92, playerZ + moveZ * step));
      const facing = Math.abs(moveX) > 0.08
        ? (moveX > 0 ? 1 : -1)
        : (fighter.facing || (index === 0 ? 1 : -1));

      const predicted = {
        ...current,
        players: current.players.map((player, playerIndex) =>
          playerIndex === index
            ? { ...player, x: nextX, z: nextZ, facing, pose: 'walk' }
            : player
        )
      };
      // Update the render source immediately; React state is refreshed at 30 fps,
      // independently from the slower network round-trip.
      roomRef.current = predicted;
      localMovementRef.current = { roomId: current.id, playerIndex: index, x: nextX, z: nextZ, lastInputAt: Date.now() };
      if (timestamp - lastJoystickRenderAt.current >= 90) {
        lastJoystickRenderAt.current = timestamp;
        setRoom(predicted);
      }

      // Only send snapshots to the server periodically. A slow response must never
      // freeze local movement while the joystick is still held.
      if (timestamp - lastMoveSyncAt.current >= 180 && !moveBusy.current) {
        lastMoveSyncAt.current = timestamp;
        moveBusy.current = true;
        const moveBody = {
          room_id: current.id,
          player_index: index,
          action: 'move',
          x: nextX,
          z: nextZ,
          facing,
          pose: 'walk'
        };
        void api.post('/api/rooms/action', moveBody)
          .catch(async (error: any) => {
            if (!(error?.message || '').includes('ROOM_CONFLICT')) throw error;
            await new Promise(resolve => setTimeout(resolve, 45));
            return api.post('/api/rooms/action', moveBody);
          })
          .then(response => {
            const data = response?.data ?? response;
            const latest = roomRef.current;
            if (data?.room && data.room.updatedAt >= (latest?.updatedAt || 0)) {
              acceptIncomingRoom(data.room);
            }
          })
          .catch(() => {})
          .finally(() => {
            moveBusy.current = false;
            if (finalMovePending.current) {
              finalMovePending.current = false;
              const finalPosition = localMovementRef.current;
              if (finalPosition && roomRef.current?.id === finalPosition.roomId) {
                void action('move', { x: finalPosition.x, z: finalPosition.z, pose: 'idle' });
              }
            }
          });
      }
    }

    joystickAnimationFrame.current = requestAnimationFrame(tickJoystickMovement);
  }


  useEffect(() => {
    if (!room || room.status !== 'fighting') {
      keyboardMoveKeys.current.clear();
      keyboardMovementActive.current = false;
      if (keyboardMoveTimer.current !== null) window.clearInterval(keyboardMoveTimer.current);
      keyboardMoveTimer.current = null;
      return;
    }

    const movementKeys = new Set(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright']);
    const readInput = () => {
      const keys = keyboardMoveKeys.current;
      const x = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
      const y = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
      joystickVector.current = { x, y };
      const moving = Math.hypot(x, y) > 0.12;
      keyboardMovementActive.current = moving;

      if (room.arena3d) {
        if (moving && joystickPointer.current === null && joystickAnimationFrame.current === null) {
          lastJoystickTickAt.current = 0;
          joystickAnimationFrame.current = requestAnimationFrame(tickJoystickMovement);
        } else if (!moving && joystickPointer.current === null) {
          if (joystickAnimationFrame.current !== null) cancelAnimationFrame(joystickAnimationFrame.current);
          joystickAnimationFrame.current = null;
          const anchor = localMovementRef.current;
          if (anchor && anchor.roomId === room.id && anchor.playerIndex === playerIndexRef.current) {
            void action('move', { x: anchor.x, z: anchor.z, pose: 'idle' });
          }
        }
        return;
      }

      if (moving && keyboardMoveTimer.current === null) {
        keyboardMoveTimer.current = window.setInterval(() => {
          if (!keyboardMovementActive.current || actionBusy.current) return;
          const current = roomRef.current;
          const index = playerIndexRef.current;
          const fighter = current && index !== null ? current.players[index] : null;
          if (!current || !fighter || current.status !== 'fighting') return;
          const input = joystickVector.current;
          if (Math.hypot(input.x, input.y) <= 0.12) return;
          const speed = fighter.id === 'daniel' || fighter.id === 'danielSecret' ? 0.105 : 0.085;
          const currentX = typeof fighter.x === 'number' ? fighter.x : (index === 0 ? 0.28 : 0.72);
          const nextX = Math.max(0.06, Math.min(0.94, currentX + input.x * speed));
          const facing = Math.abs(input.x) > 0.12 ? (input.x > 0 ? 1 : -1) : (fighter.facing || (index === 0 ? 1 : -1));
          const predicted = {
            ...current,
            players: current.players.map((player, playerIndex) =>
              playerIndex === index ? { ...player, x: nextX, facing, pose: 'walk' } : player
            )
          };
          roomRef.current = predicted;
          setRoom(predicted);
          void action('move', { x: nextX, facing, pose: 'walk' });
        }, 95);
      } else if (!moving && keyboardMoveTimer.current !== null) {
        window.clearInterval(keyboardMoveTimer.current);
        keyboardMoveTimer.current = null;
        void action('move', { pose: 'idle' });
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (!movementKeys.has(key)) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      event.preventDefault();
      keyboardMoveKeys.current.add(key);
      readInput();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (!movementKeys.has(key)) return;
      keyboardMoveKeys.current.delete(key);
      readInput();
    };
    const onBlur = () => {
      keyboardMoveKeys.current.clear();
      readInput();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      keyboardMoveKeys.current.clear();
      keyboardMovementActive.current = false;
      if (keyboardMoveTimer.current !== null) window.clearInterval(keyboardMoveTimer.current);
      keyboardMoveTimer.current = null;
      if (joystickPointer.current === null && joystickAnimationFrame.current !== null) {
        cancelAnimationFrame(joystickAnimationFrame.current);
        joystickAnimationFrame.current = null;
      }
    };
  }, [room?.id, room?.status, room?.arena3d, playerIndex, action]);

  function handleJoystickMove(event: PointerEvent<HTMLDivElement>) {
    if (joystickPointer.current !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    const max = Math.max(1, Math.min(rect.width, rect.height) * 0.25);
    const distance = Math.hypot(dx, dy);
    const scale = distance > max ? max / Math.max(distance, 0.001) : 1;
    let x = (dx * scale) / max;
    let y = (dy * scale) / max;
    const magnitude = Math.hypot(x, y);
    const deadZone = 0.10;
    if (magnitude <= deadZone) {
      x = 0;
      y = 0;
    } else {
      const response = (Math.min(1, magnitude) - deadZone) / (1 - deadZone);
      x = (x / magnitude) * response;
      y = (y / magnitude) * response;
    }
    joystickVector.current = { x, y };
    setStick({ x, y });

    // The 3D loop keeps moving while the stick is held, even without new pointer events.
    if (roomRef.current?.arena3d) return;

    const now = Date.now();
    if (Math.hypot(x, y) > 0.12 && now - lastMoveAt.current > 75 && !moveBusy.current) {
      const current = roomRef.current;
      const index = playerIndexRef.current;
      const fighter = current && index !== null ? current.players[index] : null;
      if (fighter && current) {
        lastMoveAt.current = now;
        const baseSpeed = fighter.id === 'daniel' || fighter.id === 'danielSecret' ? 0.030 : fighter.id === 'kim' || fighter.id === 'kimSecret' ? 0.025 : 0.024;
        const speed = current.arena3d ? baseSpeed : (fighter.id === 'daniel' || fighter.id === 'danielSecret' ? 0.11 : fighter.id === 'kim' || fighter.id === 'kimSecret' ? 0.07 : 0.085);
        const nextX = Math.max(current.arena3d ? 0.08 : 0.06, Math.min(current.arena3d ? 0.92 : 0.94, (fighter.x ?? (index === 0 ? 0.28 : 0.72)) + x * speed));
        const currentZ = fighter.z ?? (index === 0 ? 0.72 : 0.28);
        const depthDirection = index === 0 ? 1 : -1;
        const nextZ = current.arena3d ? Math.max(0.08, Math.min(0.92, currentZ + y * speed * depthDirection)) : currentZ;
        const facing = Math.abs(x) > 0.12 ? (x > 0 ? 1 : -1) : (fighter.facing || (index === 0 ? 1 : -1));
        const predicted = { ...current, players: current.players.map((p, i) => i === index ? { ...p, x: nextX, z: nextZ, facing, pose: 'walk' } : p) };
        roomRef.current = predicted; setRoom(predicted);
        moveBusy.current = true;
        const moveBody = { room_id: current.id, player_index: index, action: 'move', x: nextX, z: current.arena3d ? nextZ : undefined, facing, pose: 'walk' };
        void api.post('/api/rooms/action', moveBody)
          .catch(async (error: any) => { if (!(error?.message || '').includes('ROOM_CONFLICT')) throw error; await new Promise(resolve => setTimeout(resolve, 45)); return api.post('/api/rooms/action', moveBody); })
          .then(response => { const data = response?.data ?? response; if (data?.room && data.room.updatedAt >= (roomRef.current?.updatedAt || 0)) { roomRef.current = data.room; setRoom(data.room); } })
          .catch(() => {})
          .finally(() => { moveBusy.current = false; });
      }
    }
  }

  function startJoystick(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    joystickPointer.current = event.pointerId;
    handleJoystickMove(event);
    if (roomRef.current?.arena3d) {
      lastJoystickTickAt.current = 0;
      lastJoystickRenderAt.current = 0;
      lastMoveSyncAt.current = 0;
      if (joystickAnimationFrame.current !== null) cancelAnimationFrame(joystickAnimationFrame.current);
      joystickAnimationFrame.current = requestAnimationFrame(tickJoystickMovement);
    }
  }

  function stopJoystick(event: PointerEvent<HTMLDivElement>) {
    if (joystickPointer.current !== event.pointerId) return;
    joystickPointer.current = null;
    joystickVector.current = { x: 0, y: 0 };
    if (joystickAnimationFrame.current !== null) {
      cancelAnimationFrame(joystickAnimationFrame.current);
      joystickAnimationFrame.current = null;
    }
    setStick({ x: 0, y: 0 });
    const anchor = localMovementRef.current;
    const index = playerIndexRef.current;
    if (anchor && roomRef.current?.id === anchor.roomId && index === anchor.playerIndex && roomRef.current.arena3d) {
      finalMovePending.current = true;
      if (!moveBusy.current) {
        finalMovePending.current = false;
        void action('move', { x: anchor.x, z: anchor.z, pose: 'idle' });
      }
    } else {
      void action('move', { pose: 'idle' });
    }
  }

  async function copyRoomCode() {
    const value = room?.id || code;
    try {
      await navigator.clipboard.writeText(value);
      setToast('הקוד הועתק!');
    } catch {
      setToast('קוד החדר: ' + value);
    }
    window.setTimeout(() => setToast(''), 1900);
  }

  async function rematch() {
    if (room?.mode === 'worldBot') worldCreditsAwardedRoom.current = '';
    await action('reset');
  }

  if (!maintenanceReady || maintenanceEnabled) return (
    <main dir="rtl" className="maintenanceScreen">
      <section className="maintenanceCard">
        <div className="maintenanceIcon">🛠️</div>
        <div className="maintenanceEyebrow">מכות רחוב</div>
        <h1>אנחנו עובדים על המשחק!</h1>
        <p>המשחק נמצא כרגע בשדרוגים ובעבודות תחזוקה כדי לחזור אליכם טוב יותר.</p>
        <strong>נפתח שוב בקרוב ❤️</strong>
        {!maintenanceReady && <small>מתחברים לשרת...</small>}
        {maintenanceEnabled && <div className="maintenanceAdmin">
          <h2>כניסת מנהל</h2>
          <p>יש לך קוד פתיחה? אפשר לפתוח את המשחק לכולם.</p>
          <input value={maintenanceCode} onChange={event => setMaintenanceCode(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') submitMaintenanceCode(); }} placeholder="הקלד קוד מנהל" autoComplete="off" />
          <button onClick={submitMaintenanceCode} disabled={maintenanceBusy || !maintenanceCode.trim()}>{maintenanceBusy ? 'בודק...' : 'פתיחת המשחק לכולם'}</button>
          {maintenanceMessage && <small>{maintenanceMessage}</small>}
        </div>}
      </section>
    </main>
  );


  const worldFighters = characters.map(character => {
    const unlocked = !blockedCharacters.includes(character.id)
      && (character.id !== 'robot' || robotUnlocked)
      && (character.id !== 'bibi' || bibiUnlocked)
      && (character.id !== 'goku' || gokuUnlocked)
      && (character.id !== 'sonGoku' || secretFighters.includes('sonGoku'))
      && (character.id !== 'saiknik' || secretFighters.includes('saiknik'))
      && (character.id !== 'adminGuy' || secretFighters.includes('adminGuy'))
      && (character.id !== 'gingerBrown' || secretFighters.includes('gingerBrown'))
      && (character.id !== 'adolfDivanu' || secretFighters.includes('adolfDivanu'))
      && (character.id !== 'rebeccaUpgraded' || secretFighters.includes('rebeccaUpgraded'))
      && (character.id !== 'pizzaWhite' || secretFighters.includes('pizzaWhite'))
      && (character.id !== 'franklinPlus' || franklinUnlocked)
      && (!character.id.endsWith('Secret') || secretFighters.includes(character.id))
      && (!['eladAir','eitanBurp'].includes(character.id) || secretFighters.includes(character.id));
    const special = character.role.toUpperCase().includes('SECRET')
      || character.role.toUpperCase().includes('BOSS')
      || ['robot','eladAir','eitanBurp'].includes(character.id);
    return {
      id: character.id,
      name: upgradedForms[character.id] && character.upgradeName ? character.upgradeName : character.name,
      emoji: character.emoji,
      color: character.color,
      photo: spritePaths[character.id] || character.photo,
      special,
      unlocked
    };
  });
  return (
    <main dir="rtl" className={(room?.status === 'fighting' ? 'inFight' : '') + ((arenaMode === '3d' || room?.arena3d) ? ' arena3dBeta' : '')}>
      {onExit && <button className="backTo3d" onClick={onExit}>⬅ חזרה ללובי התלת־ממד</button>}
      <header>
        <div className="brand" onClick={() => setLogoTapCount(current => { const next = current + 1; if (next >= 5) { setToast('🥚 מצאת את ביצת ההפתעה! הלימון מוסר לך שלום 🍋'); return 0; } return next; })}>
          <b>⚔ מכות רחוב</b>
          <small>ARCADE DUEL · 1V1</small>
        </div>
        <div className="headerActions">
          <span className={'net ' + (online ? 'on' : '')}>● {online ? 'מחובר' : 'מתחבר...'}</span>
          <button className="settingsGear" aria-label="הגדרות" title="הגדרות" onClick={() => { setSettingsNickname(nickname); setSettingsTab('general'); setShowSettings(true); }}>⚙</button>
        </div>
      </header>

      {showNamePopup && !room && (
        <div className="namePopupOverlay" role="dialog" aria-modal="true" aria-labelledby="player-name-title">
          <section className="namePopup">
            <small>PLAYER 01 / YOUR NAME</small>
            <h2 id="player-name-title">איך קוראים לך?</h2>
            <p>בחר שם שיופיע בקרבות ובחדרים שלך.</p>
            <input
              value={nickname}
              onChange={event => setNickname(event.target.value.slice(0, 20))}
              onKeyDown={event => { if (event.key === 'Enter') confirmPlayerName(); }}
              placeholder="הקלד את השם שלך..."
              maxLength={20}
              autoFocus
            />
            <button disabled={nickname.trim().length < 2} onClick={confirmPlayerName}>יאללה, מתחילים ⚔</button>
            <small className="namePopupNote">לא צריך חשבון כדי להתחיל. אפשר לקשר חשבון ולשמור התקדמות בענן בהמשך.</small>
          </section>
        </div>
      )}

      {showSettings && (
        <div className="namePopupOverlay settingsOverlay" role="dialog" aria-modal="true" aria-labelledby="settings-title">
          <section className="namePopup settingsPopup">
            <small>GAME SETTINGS</small>
            <h2 id="settings-title">הגדרות משחק ⚙</h2>
            <div className="settingsTabs" role="tablist" aria-label="Settings sections">
              <button type="button" role="tab" aria-selected={settingsTab === 'general'} className={settingsTab === 'general' ? 'settingsTab selected' : 'settingsTab'} onClick={() => setSettingsTab('general')}>General</button>
              <button type="button" role="tab" aria-selected={settingsTab === 'graphics'} className={settingsTab === 'graphics' ? 'settingsTab selected' : 'settingsTab'} onClick={() => setSettingsTab('graphics')}>Graphics</button>
            </div>
            {settingsTab === 'general' ? (
              <>
                <label className="settingsLabel">שינוי כינוי</label>
                <input value={settingsNickname} onChange={event => setSettingsNickname(event.target.value.slice(0, 20))} maxLength={20} placeholder="הכינוי החדש שלך" />
                <button onClick={() => void saveSettingsNickname()} disabled={settingsNickname.trim().length < 2}>שמור כינוי</button>
                <div className="settingsDivider" />
                <label className="settingsLabel">מצב תצוגה</label>
                <div className="modeChoices">
                  <button className={arenaMode === '2d' ? 'modeChoice selected' : 'modeChoice'} onClick={() => chooseArenaMode('2d')}>2D <small>רגיל · מומלץ</small></button>
                  <button className={arenaMode === '3d' ? 'modeChoice selected' : 'modeChoice'} onClick={() => chooseArenaMode('3d')}>3D <small>זירה תלת־ממדית מלאה</small></button>
                </div>
                <p className="betaNotice">מצב 3D מציג את זירת הקרב, התאורה והלוחמים בתוך סצנה תלת־ממדית.</p>
              </>
            ) : (
              <>
                <div className="graphicsIntro">
                  <b>Graphics quality</b>
                  <span>Choose how detailed and smooth the 3D scenes look.</span>
                </div>
                <div className="graphicsPresets">
                  {([
                    { id: 'medium' as GraphicsPreset, name: 'Medium', note: 'Balanced' },
                    { id: 'high' as GraphicsPreset, name: 'High', note: 'Sharper shadows' },
                    { id: 'extra-high' as GraphicsPreset, name: 'Extra High', note: 'Detailed lighting' },
                    { id: 'ultra-high' as GraphicsPreset, name: 'Ultra High', note: 'Maximum quality' }
                  ]).map(option => (
                    <button key={option.id} type="button" className={graphicsPreset === option.id ? 'graphicsPreset selected' : 'graphicsPreset'} onClick={() => { setGraphicsPreset(option.id); safeStorage.setItem('street-fight-graphics-preset', option.id); }}>
                      <span>{option.name}</span><small>{option.note}</small>{graphicsPreset === option.id && <b className="graphicsSelected">✓ ACTIVE</b>}
                    </button>
                  ))}
                </div>
                <label className="fpsToggle">
                  <input type="checkbox" checked={showFps} onChange={event => { setShowFps(event.target.checked); safeStorage.setItem('street-fight-show-fps', String(event.target.checked)); }} />
                  <span><b>Show FPS</b><small>Display the live frame rate in 3D scenes.</small></span>
                </label>
                <p className="graphicsWarning">Ultra High uses higher render resolution, anisotropic texture filtering and real-time soft shadows. It can reduce FPS on weaker devices.</p>
              </>
            )}
            <button className="settingsClose" onClick={() => setShowSettings(false)}>סגור</button>
          </section>
        </div>
      )}

      {!room && storyOpen && (
        <section className="storyModePage" dir="rtl">
          {storyCutscene>=0?(
            <div className="storyCinema">
              <div className="storyCinemaArt storyCinemaImage" key={storyCutscene}>
                <img
                  src={({
                    1: ['https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-01-scene-01.png','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-01-scene-02.jpg','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-01-scene-03.png','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-01-scene-03.png','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-01-scene-03.png'],
                    2: ['https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-02-scene-01.png','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-02-scene-02.png','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-02-scene-03.png','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-02-scene-03.png','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-02-scene-03.png'],
                    3: ['https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-03-scene-01.png','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-03-scene-02.png','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-03-scene-03.png','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-03-scene-03.png','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-03-scene-03.png'],
                    4: ['https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-04-scene-01.png','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-04-scene-02.png','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-04-scene-03.png','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-04-scene-03.png','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-04-scene-03.png'],
                    5: ['https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-05-scene-01.png','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-05-scene-02.png','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-05-scene-02.png','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-05-scene-02.png','https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-05-scene-02.png']
                  }[storyEpisodePending] || [])[storyCutscene] || 'https://app-c8q5qt.v2.appdeploy.ai/resources/story/episode-01-scene-01.png'}
                  alt={['החללית מתקרבת לשמש','האות המסתורי משנת 2022','המבנה המסתורי ליד השמש','המפגש עם היצור','סיום המשימה'][storyCutscene] || 'סצנה מתוך תקרית 2022'}
                  loading="eager"
                />
                <div className="storyImageShade"/>
              </div>
              <small>תקרית 2022 · פרק {storyEpisodePending}</small>
              {(() => {
                const storyChapters = {
                  1: [
                    ['המשימה אל השמש','שנת 2022. סוכנות החלל שולחת משלחת מיוחדת לחקור אזור מסתורי סמוך לשמש. שבותה, דניאל יונה ואסיף האיכותי נבחרים למשימה.'],
                    ['שלושה לוחמים, חללית אחת','השלושה עולים לחללית מחקר מיוחדת. הם מתבדחים בדרך כאילו מדובר בעוד יום רגיל. איש מהם לא יודע מה מחכה להם.'],
                    ['משהו זז בתוך האור','כשהם מתקרבים לפני השטח, החיישנים קולטים אות מוזר. מתוך הבוהק מופיעה צורה לא מוכרת — יצור קוסמי עתיק.'],
                    ['המפגש הראשון','היצור תוקף בלי אזהרה! הצוות מצליח להגן על עצמו, אבל מבין שזה רק תחילתו של הסיפור. עכשיו צריך להילחם ולגלות מה הוא רוצה.'],
                    ['אין דרך חזרה','הצוות שרד את הקרב הקשה, אבל היצור הקוסמי פגע בחללית והשמיד אותה. כל האספקה אבדה על פני השמש. שבותה, דניאל ואסיף עדיין בחיים — אבל עכשיו הם תקועים, בלי ספינה ובלי ציוד.']
                  ],
                  2: [
                    ['שורדים על פני השמש','האבק הלוהט שוקע. השלושה מתעוררים בין שברי החללית ומבינים שהקשר לכדור הארץ נותק. הם חייבים למצוא מחסה לפני שהחום יכריע אותם.'],
                    ['עקבות בחול הזוהר','אסיף מגלה סימנים מסתוריים שמובילים הרחק מאזור ההתרסקות. הם נראים כאילו מישהו עבר שם לפני דקות — אבל אין שום יצור בסביבה.'],
                    ['אות מהעומק','מכשיר קשר שבור מתחיל לפלוט שוב את אותו אות משנת 2022. הפעם הוא מגיע מתחת לפני השטח, כאילו משהו מנסה להוביל אותם למקום מסוים.'],
                    ['שומר השער','כשהצוות מגיע לפתח מערה, יצור קטן ומהיר מגיח ותוקף. הוא שומר על הכניסה ולא מתכוון לתת להם לעבור בלי קרב.'],
                    ['הדרך למטה','אחרי הניצחון, השלושה נכנסים למערה ומוצאים סימן זהה לזה שעל החללית. מישהו ידע שהם יגיעו לכאן — והמסע רק מתחיל.']
                  ],
                  3: [
                    ['עיר קבורה','מעבר למערה מתגלה מבנה עצום שקבור מתחת לפני השמש. הקירות עשויים מחומר שאינו מוכר לשום מדען בכדור הארץ.'],
                    ['הודעה עתיקה','על הקיר נדלקת הקרנה שמציגה שלושה צללים. היא נראית בדיוק כמו שבותה, דניאל ואסיף — למרות שהמבנה עתיק באלפי שנים.'],
                    ['היצור מתקרב','רעידות עוברות במבנה. אותו יצור קוסמי מהחללית מופיע שוב, אבל הפעם הוא לא תוקף. הוא עומד מולם ומצביע אל תוך העיר.'],
                    ['מבחן הכוח','דלת ענקית ננעלת מאחוריהם, ומערכת ההגנה של העיר מתעוררת. כדי להמשיך, השלושה יצטרכו לעבור את השומר שלה.'],
                    ['הסוד הראשון','לאחר הקרב, נחשף מסר: היצור אינו האויב האמיתי. הוא ניסה להזהיר אותם מפני משהו שמתעורר עמוק בתוך השמש.']
                  ],
                  4: [
                    ['האזהרה','המסר העתיק נקטע בפתאומיות. אור אדום מתפשט ברחבי העיר, והיצור הקוסמי נעלם כאילו הרגיש סכנה מתקרבת.'],
                    ['הצללים מתעוררים','דמויות משוריינות יוצאות מתוך הקירות ותוקפות את הצוות. הן מגיבות לכל תנועה ומנסות להרחיק אותם מליבת המבנה.'],
                    ['מלכודת בעיר','השלושה מגלים שהמסדרונות משתנים סביבם. מישהו מפעיל את המלכודות מרחוק, ומכיר כל צעד שהם עושים.'],
                    ['פריצה קדימה','כדי לעצור את המלכודות, הצוות חייב להביס את שומר המערכת. הקרב מתנהל מול שער האנרגיה המרכזי.'],
                    ['מי מפעיל את זה?','השער נפתח, ועל המסך מופיע סימן של גוף נוסף שנמצא מתחת לעיר. הם לא לבד במקום הזה.']
                  ],
                  5: [
                    ['המחסה האחרון','השלושה מוצאים תחנת מחקר נטושה ומנסים להפוך אותה לבסיס. נשארו להם מעט מים, מעט ציוד, ואין דרך להזעיק עזרה.'],
                    ['אספקה בסכנה','מערכת האחסון מתעוררת ומסמנת שיש ציוד חיוני בחדר נעול. אבל יצור שומר חוסם את הדרך.'],
                    ['תיקון הקשר','דניאל מצליח להפעיל משדר ישן. לרגע נשמע קול מכדור הארץ — ואז מישהו עונה מתוך השמש עצמה.'],
                    ['המתקפה על הבסיס','גל של יצורים מסתער על התחנה. השלושה חייבים להגן על המקום ועל המשדר שבנו.'],
                    ['קול מוכר','השידור חוזר, והפעם נשמעת הודעה ברורה: אל תסמכו על האות. הוא לא נשלח כדי להציל אתכם.']
                  ],
                  6: [
                    ['מקור האנרגיה','הצוות מוצא גביש עצום שמזין את העיר העתיקה. הוא פועם בקצב שמזכיר לב, ומגיב לנוכחות של שלושתם.'],
                    ['כוח לא צפוי','הגביש מעניק להם יכולת חדשה, אבל כל שימוש בה גורם למבנה לרעוד. הם חייבים להבין איך לשלוט בכוח.'],
                    ['המחיר של הכוח','היצור הקוסמי חוזר ומנסה לעצור אותם. הוא מראה להם חזיון של העיר מתפוררת אם ימשיכו להשתמש בגביש.'],
                    ['שומר הגביש','מערכת ההגנה שולחת את הלוחם החזק ביותר שלה. כדי להמשיך, השלושה יצטרכו להילחם בלי לאבד שליטה בכוח החדש.'],
                    ['הבחירה','הם מצליחים לייצב את הגביש, אך מגלים שהוא רק מפתח. משהו גדול בהרבה נעול עמוק מתחת לפני השמש.']
                  ],
                  7: [
                    ['סערה קוסמית','השמיים מעל העיר משתנים. מערבולת אנרגיה ענקית נוצרת, וכל המבנים מתחילים להישאב לכיוונה.'],
                    ['הדרך נסגרת','המעבר חזרה לתחנה נחסם. הצוות חייב למצוא מסלול חלופי דרך אזור מלא ביצורים שנמשכים אל הסערה.'],
                    ['היצור נלחם לצידם','לראשונה, היצור הקוסמי מצטרף לקרב ועוזר להם. אבל הוא נפגע ומאותת שהסערה מכוונת אליו.'],
                    ['לב הסערה','במרכז המערבולת מחכה שומר עצום שמגן על מקור האנרגיה. הקרב מולו מטלטל את כל העיר.'],
                    ['הסערה נרגעת','המקור מושבת והסערה נחלשת. לפני שהוא נעלם, היצור משאיר להם סימן שמצביע על הדרך אל הליבה.']
                  ],
                  8: [
                    ['אין דרך חזרה','המסלול אל פני השטח קורס מאחוריהם. השלושה מבינים שאין אפשרות לסגת — הם חייבים להגיע לליבה.'],
                    ['המסדרון האחרון','הם עוברים דרך מסדרון עתיק שמציג תמונות מהעבר של השמש. באחת מהן מופיע אותו סימן משנת 2022.'],
                    ['האמת מתגלה','האות לא היה קריאת מצוקה. הוא היה מנגנון שנועד למשוך מישהו אל הליבה ולשחרר את מה שכלוא בה.'],
                    ['שומר המעבר','יצור משוריין חוסם את הדרך האחרונה. הוא חזק מכל מה שפגשו עד עכשיו, אבל השלושה כבר למדו להילחם יחד.'],
                    ['מול הליבה','השער נפתח. מאחוריו נמצא מקור האות — וגם הדבר שהיצור הקוסמי ניסה למנוע מהם להעיר.']
                  ],
                  9: [
                    ['האויב האמיתי','מתוך הליבה מתעורר יצור ענקי, שונה מכל מה שפגשו. האנרגיה שלו משתלטת על המבנה ומכבה את כל האורות.'],
                    ['הקרב מתחיל','היצור תוקף בגלי אנרגיה. השלושה מתחלקים בתפקידים ומנסים למצוא נקודת חולשה לפני שהליבה תקרוס.'],
                    ['היצור הקוסמי חוזר','בן הברית המסתורי מופיע שוב ומגן עליהם. עכשיו ברור שהוא שמר על הליבה במשך שנים רבות.'],
                    ['ההזדמנות האחרונה','הצוות מצליח לחשוף את מקור הכוח של האויב. נותר להם חלון קצר לפגוע בו לפני שיתחזק שוב.'],
                    ['ניצחון זמני','האויב נחלש ונעלם בתוך הליבה, אבל המבנה מתחיל להתפרק. הם ניצחו בקרב — לא במלחמה.']
                  ],
                  10: [
                    ['הכול קורס','הליבה יוצאת משליטה. גלים של אנרגיה עוברים בעיר, והחללית ההרוסה היא התקווה היחידה שלהם לברוח.'],
                    ['מרוץ נגד הזמן','השלושה רצים בחזרה דרך המבנה המתמוטט. כל מעבר נסגר מאחוריהם והיצור הקוסמי מנסה לפנות להם דרך.'],
                    ['הקרבה','כדי לפתוח את היציאה, מישהו חייב להישאר ליד מנגנון הליבה. הצוות מסרב להיפרד ומחפש פתרון אחר.'],
                    ['הבריחה','הם מפעילים את הגביש ומצליחים להגיע אל פני השטח. מאחוריהם העיר נבלעת באור, והאות משנת 2022 נעלם.'],
                    ['סוף ההתחלה','שבותה, דניאל ואסיף שרדו, אבל עדיין אין להם חללית או דרך בטוחה הביתה. כשהם מביטים לשמיים, אות חדש נדלק — הפעם מכיוון כדור הארץ. תקרית 2022 רחוקה מלהסתיים.']
                  ]
                };
                const scenes = storyChapters[storyEpisodePending] || storyChapters[1];
                const scene = scenes[storyCutscene] || scenes[0];
                return <><h1>{scene[0]}</h1><p>{scene[1]}</p></>;
              })()}
              <div className="storyCinemaControls"><button onClick={()=>setStoryCutscene(-1)}>חזרה לפרקים</button><button className="primary" onClick={()=>storyCutscene<3?setStoryCutscene(storyCutscene+1):storyCutscene===3?void startStoryEpisode(storyEpisodePending):setStoryCutscene(-1)}>{storyCutscene<3?'המשך ▶':storyCutscene===3?'צא לקרב ⚔':'סיום פרק '+storyEpisodePending+' ✓'}</button></div>
            </div>
          ):(
            <>
              <button className="storyBack" onClick={()=>setStoryOpen(false)}>← חזרה למשחק</button>
              <div className="storyBanner"><small>מכות רחוב · מצב סיפור</small><h1>תקרית 2022</h1><p>שלושה לוחמים. משימה אחת. תעלומה שמחכה בתוך השמש.</p><div className="storySunLarge">☀️</div></div>
              <section className="storyPanel"><h2>בחר את חבר הצוות שלך</h2><p>במצב הסיפור אפשר לשחק רק עם שלושת חברי המשלחת.</p>
                <div className="storyCharacterChoices">{(['shavuta','daniel','asif'] as Id[]).map(id=>{const c=characters.find(item=>item.id===id)!;return <button key={id} className={storyCharacter===id?'storyCharacter selected':'storyCharacter'} onClick={()=>setStoryCharacter(id)}><span className="storyMiniSuit"><img src={c.photo} alt={c.name}/></span><b>{c.name}</b><small>{c.hp} HP · {c.role==='SPEED'?'מהיר':c.role==='TANK'?'עמיד':'מאוזן'}</small></button>;})}</div>
              </section>
              <section className="storyPanel"><div className="storyChapterHeading"><div><small>פרק 1 · 10 פרקים</small><h2>המסע אל השמש</h2></div><b>{storyCompleted.length}/10 הושלמו</b></div>
                <div className="storyProgress"><i style={{width:(storyCompleted.length*10)+'%'}}/></div>
                <div className="storyEpisodes">{[{episode:1,name:'האות הראשון'},{episode:2,name:'צל בתוך האור'},{episode:3,name:'היצור מתקרב'},{episode:4,name:'התקפת הפתע'},{episode:5,name:'מגינים על החללית'},{episode:6,name:'הכוח מתעורר'},{episode:7,name:'סערה קוסמית'},{episode:8,name:'אין דרך חזרה'},{episode:9,name:'הקרב הקשה'},{episode:10,name:'אובדן החללית'}].map(({episode,name})=>{const unlocked=episode===1||storyCompleted.includes(episode-1);const done=storyCompleted.includes(episode);const hp=75+(episode-1)*24;return <div className={'storyEpisode '+(done?'done ':'')+(unlocked?'':'locked')} key={episode}><div className="storyEpisodeNumber">{done?'✓':episode}</div><div className="storyEpisodeInfo"><b>{name}</b><small>היצור הקוסמי · {hp} HP</small></div><button disabled={!unlocked||busy} onClick={()=>{setStoryEpisodePending(episode);setStoryCutscene(0);}}>{done?'שחק שוב':unlocked?'התחל':'🔒 נעול'}</button></div>;})}</div>
                <p className="storyNote">היצור מתחזק מעט בכל פרק. כל הקרבות ניתנים לניצחון עם אחד משלושת חברי הצוות. הרובוט הוא רק דמות זמנית ליצור הקוסמי.</p>
              </section>
            </>
          )}
        </section>
      )}

      {!room && !storyOpen && !world3DOpen ? (
        <>
          <section className="hero">
            <label>● READY PLAYER ONE?</label>
            <h1>הזירה שלך.<br /><em>החוקים שלך.</em></h1>
            <p>קרב ארקייד דו־ממדי בזמן אמת. בוחרים לוחם, מצטרפים מאותו קוד בשני מכשירים ונלחמים עם ג׳ויסטיק מגע.</p>
            <div className="tags">
              <span>⚔ 1 על 1</span><span>◉ מולטיפלייר</span><span>▣ מותאם לנייד</span>
            </div>
            <div className="heroModeButtons"><button className="storyLaunchButton" onClick={()=>setStoryOpen(true)}>☀️ מצב סיפור · תקרית 2022</button><button className="world3DLaunchButton" onClick={()=>setWorld3DOpen(true)}><b>3D</b><small>ENTER NEON DISTRICT</small></button></div>
          </section>

          <section className="secretUnlock accountPanel">
            <small>PLAYER ACCOUNT / CLOUD SAVE</small>
            <h2>חשבון שחקן ושמירת התקדמות</h2>
            {profileId ? (
              <>
                <p>החשבון שלך מחובר. XP, דמויות, שדרוגים ומשימות נשמרים אוטומטית בענן.</p>
                <div className="accountIdentity"><span>מזהה שחקן</span><code>{profileId}</code></div>
                <button className="accountPrimary" onClick={copyProfileCredentials}>העתק מזהה וקוד שחזור</button>
                <p className="accountHelp">קוד השחזור פרטי. אל תשתף אותו עם אחרים. שמור עותק כדי שתוכל להחזיר את החשבון במכשיר אחר.</p>
              </>
            ) : (
              <>
                <p>צור חשבון כדי להעביר את ההתקדמות שלך בין מחשב לטלפון. החשבון משתמש במזהה ובקוד שחזור אישי.</p>
                <button className="accountPrimary" disabled={accountBusy} onClick={() => void createPlayerProfile()}>{accountBusy ? 'יוצר חשבון...' : 'צור חשבון ושמור את ההתקדמות'}</button>
                <div className="accountRestore">
                  <b>כבר יש לך חשבון?</b>
                  <input value={restoreProfileId} onChange={event => setRestoreProfileId(event.target.value)} placeholder="Player ID" autoComplete="off" />
                  <input value={restoreRecoveryKey} onChange={event => setRestoreRecoveryKey(event.target.value)} placeholder="Recovery code" autoComplete="off" />
                  <button disabled={accountBusy || !restoreProfileId.trim() || !restoreRecoveryKey.trim()} onClick={() => void restorePlayerProfile()}>{accountBusy ? 'טוען...' : 'טען חשבון קיים'}</button>
                </div>
              </>
            )}
            {accountMessage && <p className="accountMessage">{accountMessage}</p>}
          </section>

          <section className="panel">
            <div className="sectionHead">
              <div><small>01 / PICK YOUR FIGHTER</small><h2>בחר את הלוחם שלך</h2></div>
              <b>20 FIGHTERS</b>
            </div>
            <div className="fighters">
              {characters.filter(character => !blockedCharacters.includes(character.id) && (character.id !== 'robot' || robotUnlocked) && (character.id !== 'bibi' || bibiUnlocked) && (character.id !== 'goku' || gokuUnlocked) && (character.id !== 'sonGoku' || secretFighters.includes('sonGoku')) && (character.id !== 'saiknik' || secretFighters.includes('saiknik')) && (character.id !== 'adminGuy' || secretFighters.includes('adminGuy')) && (character.id !== 'gingerBrown' || secretFighters.includes('gingerBrown')) && (character.id !== 'adolfDivanu' || secretFighters.includes('adolfDivanu')) && (character.id !== 'rebeccaUpgraded' || secretFighters.includes('rebeccaUpgraded')) && (character.id !== 'pizzaWhite' || secretFighters.includes('pizzaWhite')) && (character.id !== 'franklinPlus' || franklinUnlocked) && (!character.id.endsWith('Secret') || secretFighters.includes(character.id)) && (!['eladAir','eitanBurp'].includes(character.id) || secretFighters.includes(character.id))).map(character => (
                <div
                  key={character.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setPick(character.id)}
                  onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') setPick(character.id); }}
                  className={'fighter ' + (pick === character.id ? 'chosen' : '')}
                  style={{ '--c': character.color } as React.CSSProperties}
                >
                  <div className="fighterArt">
                    {character.photo ? (
                      <img
                        src={character.photo}
                        alt={'התמונה של ' + character.name}
                        onError={event => {
                          event.currentTarget.style.display = 'none';
                          const fallback = event.currentTarget.nextElementSibling as HTMLElement | null;
                          if (fallback) fallback.style.display = 'flex';
                        }}
                      />
                    ) : null}
                    <div className="danielPlaceholder" style={{ display: character.photo ? 'none' : 'flex' }}>
                      <span>{character.emoji}</span>
                      <small>{character.name}</small>
                      <em>{character.id === 'daniel' ? 'מהיר' : 'לוחם מאוזן'}</em>
                    </div>
                    {pick === character.id && <i>✓ נבחר</i>}
                  </div>
                  <div className="fighterInfo">
                    <div className="fighterTop"><label>{character.role}</label><span>{character.hp} HP</span></div>
                    <h3>{upgradedForms[character.id] && character.upgradeName ? character.upgradeName : character.name}</h3>
                    {character.upgradeName && <div className="formToggle"><button type="button" onClick={event => { event.stopPropagation(); const next = { ...upgradedForms, [character.id]: false }; setUpgradedForms(next); safeStorage.setItem('street-fight-forms', JSON.stringify(next)); }}>רגיל</button><button type="button" onClick={event => { event.stopPropagation(); const next = { ...upgradedForms, [character.id]: true }; setUpgradedForms(next); safeStorage.setItem('street-fight-forms', JSON.stringify(next)); }}>משודרג</button></div>}
                    <p>{character.desc}</p>
                    <div className="hpmini"><i><b style={{ width: (character.hp / 170 * 100) + '%' }} /></i></div>
                    <small className="special">✦ {character.cost === 0 ? 'אולטימייט זמין תמיד' : 'אולטימייט בטעינה של ' + character.cost + '%'}</small>
                  </div>
                </div>
              ))}
            </div>
            <p className="hint">כל הלוחמים משתמשים בתמונות שהועלו, וגם הלימון משתמש בתמונה שלו בזמן האולטימייט.</p>
            <div className="secretUnlock">
              <small>🤖 BOT TRAINING / XP</small>
              <h2>אימונים ושדרוגים</h2>
              <p>XP זוכים רק בניצחון מול בוט. כל שדרוג עולה 50 XP, וכל דמות יכולה לקבל עד 3 שדרוגים מכל סוג.</p>
              <b>⭐ XP שיש לך: {xp}</b>
              <p>🤖 התקדמות לפתיחת הרובוט: {Math.min(robotWins, 50)}/50 ניצחונות מול בוטים</p>
              {canUpgrade ? <div className="roomBtns" style={{ marginTop: 12 }}>
                <button disabled={xp < 50 || pickedUpgrade.hp >= 5} onClick={() => upgradeSelected('hp')}>❤️ שדרג חיים ({pickedUpgrade.hp}/3)</button>
                <button disabled={xp < 50 || pickedUpgrade.damage >= 5} onClick={() => upgradeSelected('damage')}>⚔️ שדרג נזק ({pickedUpgrade.damage}/3)</button>
              </div> : <p>בחר דמות רגילה כדי לשדרג אותה.</p>}
              <small>כל שדרוג חיים מוסיף 2 HP; כל שדרוג נזק מוסיף 1 לנזק. השדרוגים עובדים גם בקרבות מול חברים.</small>
            </div>
            <div className="secretUnlock questPanel">
              <small>🎯 DAILY & WEEKLY QUESTS</small>
              <h2>משימות יומיות ושבועיות</h2>
              <p>מסיימים משימות ומקבלים XP אוטומטית. המשימות היומיות מתאפסות בכל יום UTC והשבועיות בתחילת שבוע.</p>
              <div className="questGroup"><h3>☀️ משימות יומיות · 20 XP לכל משימה (מתאפסות לאחר השלמת כולן)</h3>
                {([['botWins', 'נצח קרב אחד נגד בוט', 1], ['attacks', 'בצע 10 התקפות', 10], ['ultimates', 'הפעל אולטימייט אחד', 1], ['guards', 'בצע 5 חסימות', 5], ['dodges', 'בצע 3 התחמקויות', 3]] as [QuestKey, string, number][]).map(([key, label, target]) => <div className="questRow" key={'d-' + key}><span>{label}</span><b>{Math.min(quests.daily[key], target)}/{target} {quests.dailyClaimed.includes(key) ? '✓' : ''}</b><i><em style={{ width: Math.min(100, quests.daily[key] / target * 100) + '%' }} /></i></div>)}
              </div>
              <div className="questGroup"><h3>📅 משימות שבועיות · 100 XP לכל משימה</h3>
                {([['botWins', 'נצח 5 קרבות נגד בוטים', 5], ['attacks', 'בצע 50 התקפות', 50], ['ultimates', 'הפעל 5 אולטימייטים', 5], ['guards', 'בצע 20 חסימות', 20], ['dodges', 'בצע 10 התחמקויות', 10]] as [QuestKey, string, number][]).map(([key, label, target]) => <div className="questRow" key={'w-' + key}><span>{label}</span><b>{Math.min(quests.weekly[key], target)}/{target} {quests.weeklyClaimed.includes(key) ? '✓' : ''}</b><i><em style={{ width: Math.min(100, quests.weekly[key] / target * 100) + '%' }} /></i></div>)}
              </div>
            </div>
            <div className="secretUnlock"><small>🎟️ BATTLE PASS</small><h2>מסלול התקדמות</h2><p>המסלול החינמי פתוח לכולם. המסלול המיוחד נפתח בקוד. אין יותר טוקנים בחינם.</p><div className="questRow"><span>חינמי · 100 XP</span><b>{xp >= 100 ? 'פרס זמין' : Math.min(xp,100) + '/100 XP'}</b></div>{xp >= 100 && !passClaimed.includes('free100') && <button onClick={() => { const next = [...passClaimed, 'free100']; setPassClaimed(next); safeStorage.setItem('street-fight-pass-claimed', JSON.stringify(next)); const bonus = xp + 50; setXp(bonus); safeStorage.setItem('street-fight-bot-xp', String(bonus)); }}>קבל פרס חינמי · 50 XP</button>}<div className="questRow"><span>חינמי · 250 XP</span><b>{xp >= 250 ? 'פרס זמין' : Math.min(xp,250) + '/250 XP'}</b></div>{xp >= 250 && !passClaimed.includes('free250') && <button onClick={() => { const next = [...passClaimed, 'free250']; setPassClaimed(next); safeStorage.setItem('street-fight-pass-claimed', JSON.stringify(next)); const bonus = xp + 100; setXp(bonus); safeStorage.setItem('street-fight-bot-xp', String(bonus)); }}>קבל פרס חינמי · 100 XP</button>}<div className="questRow"><span>פרימיום · 500 XP</span><b>{premiumPassUnlocked ? (xp >= 500 ? 'פרס זמין' : Math.min(xp,500) + '/500 XP') : 'נעול בקוד'}</b></div>{premiumPassUnlocked && xp >= 500 && !passClaimed.includes('premium500') && <button onClick={() => { const next = [...passClaimed, 'premium500']; setPassClaimed(next); safeStorage.setItem('street-fight-pass-claimed', JSON.stringify(next)); const bonus = xp + 500; setXp(bonus); safeStorage.setItem('street-fight-bot-xp', String(bonus)); }}>קבל פרס פרימיום · 500 XP</button>}</div>
            <div className="secretUnlock"><small>🏴‍☠️ PIRATE SHOP</small><h2>חנות שדרוגים</h2><p>טוקן פיראטי עולה 5,000 XP. כל טוקן פותח רק גרסה משודרגת של דמות רגילה — פי 3 חיים ונזק. אין דמויות סודיות או ADMIN בחנות.</p><b>טוקנים: {pirateTokens}</b><button disabled={xp < 5000} onClick={() => { if (xp < 5000) return; const nextXp = xp - 5000; const nextTokens = pirateTokens + 1; setXp(nextXp); setPirateTokens(nextTokens); safeStorage.setItem('street-fight-bot-xp', String(nextXp)); safeStorage.setItem('street-fight-pirate-tokens', String(nextTokens)); setChestResult('קנית Pirate Token אחד ב־5,000 XP.'); }}>קנה Pirate Token · 5,000 XP</button>{chestReady && <div className="chestReveal"><img className="pirateChestArt" src="/resources/pirate-chest.png" alt="תיבת הניצחון" /><button className="primary" onClick={openVictoryChest}>🎁 לחץ לפתוח את תיבת הניצחון!</button></div>}{chestResult && <p>{chestResult}</p>}{pirateTokens > 0 && <button onClick={unlockLastSecret}>🏴‍☠️ השתמש בטוקן ופתח את {characters.find(c => c.id === lastPlayedCharacter)?.name || 'הדמות האחרונה'} המשודרגת</button>}</div>
          </section>

          <section className="panel">
            <div className="sectionHead">
              <div><small>02 / ENTER THE ARENA</small><h2>פותחים חדר לקרב</h2></div>
            </div>
            <label className="field">הכינוי שלך</label>
            <input value={nickname} onChange={event => setNickname(event.target.value)} placeholder="למשל: מלך הזירה" maxLength={20} />
            <div className="roomBtns">
              <button className="primary" disabled={busy} onClick={() => void createRoom(false)}>⚔ {busy ? 'יוצר...' : 'צור חדר חדש'}</button>
              <span>או</span>
              <div className="join">
                <input value={code} onChange={event => setCode(event.target.value.toUpperCase().slice(0, 6))} placeholder="קוד חדר" maxLength={6} />
                <button disabled={busy || code.length < 4} onClick={() => void joinRoom(false)}>הצטרף</button>
              </div>
            </div>
            <button className="primary" style={{ width: '100%', marginTop: 14 }} disabled={busy} onClick={startBotBattle}>🤖 קרב נגד בוט</button>
            <button className="bossButton" style={{ width: '100%', marginTop: 9 }} disabled={busy} onClick={startBossBattle}>☠️ קרב נגד הבוס — הרובוט הסודי</button>
            <p className="hint">הבוס חזק במיוחד: 835 HP, התקפה של 66 נזק וטיל אולטימייט של 120 נזק.</p>
            {errorMessage && <div className="error">{errorMessage}</div>}
            <p className="hint">שחקן אחד יוצר חדר ושולח את הקוד לחבר. אפשר גם להילחם בבוט לבד.</p>
          </section>

          <section className="secretUnlock">
            <small>??? / SECRET CHARACTERS</small><h2>מצא את הקודים הסודיים</h2>
            <p>הקלד קוד כדי לפתוח דמות אגדית. כל פתיחה נשמרת במכשיר שלך.</p>
            <div className="secretUnlocked">{bibiUnlocked ? '☢ ביבי פתוח' : '🔒 ביבי נעול'}　·　{gokuUnlocked ? '🔥 גוקו פתוח' : '🔒 גוקו נעול'}　·　{franklinUnlocked ? '💚 פרנקלין המשודרג פתוח' : '🔒 פרנקלין המשודרג נעול'}</div>
            <div className="secretCodeRow"><input value={secretCode} onChange={event => setSecretCode(event.target.value)} placeholder="הכנס קוד סודי" maxLength={60} /><button onClick={() => {
              const entered = secretCode.trim().toUpperCase();
              if (entered === 'ATOMSTORM') { safeStorage.setItem('street-fight-bibi-unlocked', 'true'); setBibiUnlocked(true); setPick('bibi'); setToast('☢ ביבי נפתח!'); }
              else if (entered === 'SKYBREAKER') { safeStorage.setItem('street-fight-goku-unlocked', 'true'); setGokuUnlocked(true); setPick('goku'); setToast('🔥 גוקו נפתח!'); }
              else if (entered === 'GREENVAULT') { safeStorage.setItem('street-fight-franklin-unlocked', 'true'); setFranklinUnlocked(true); setPick('franklinPlus'); setToast('💚 פרנקלין המשודרג נפתח!'); }
              else if (entered === 'SON-GOKU-ASCENSION-9K4P-73QX') { const next = [...new Set([...secretFighters, 'sonGoku'])]; setSecretFighters(next); safeStorage.setItem('street-fight-secret-fighters', JSON.stringify(next)); setPick('sonGoku'); setToast('🔥 סון גוקו נפתח!'); }
              else if (entered === 'STICKMAN-BOX-20COIN-7Q4M') { const next = [...new Set([...secretFighters, 'saiknik'])]; setSecretFighters(next); safeStorage.setItem('street-fight-secret-fighters', JSON.stringify(next)); setPick('saiknik'); setToast('📦 סייקניק נפתח!'); }
              else if (entered === 'ADMIN-GUY-OMEGA-8V2R-61MX') { const next = [...new Set([...secretFighters, 'adminGuy'])]; setSecretFighters(next); safeStorage.setItem('street-fight-secret-fighters', JSON.stringify(next)); setPick('adminGuy'); setToast('♾️ ADMIN גיא נפתח!'); }
              else if (entered === 'GINGER-BROWN-DESTROYER-7K4M-92QX') { const next = [...new Set([...secretFighters, 'gingerBrown'])]; setSecretFighters(next); safeStorage.setItem('street-fight-secret-fighters', JSON.stringify(next)); setPick('gingerBrown'); setToast('💥 מיסטר ג׳ינג׳ר בראון נפתח!'); }
              else if (entered === 'ADOLF-DIVANU-ATOMIC-8R4X-29QK') { const next = [...new Set([...secretFighters, 'adolfDivanu'])]; setSecretFighters(next); safeStorage.setItem('street-fight-secret-fighters', JSON.stringify(next)); setPick('adolfDivanu'); setToast('☢️ אדולף דיוונו נפתח!'); }
              else if (entered === 'REBECCA-IRON-TANK-6P3M-81QZ') { const next = [...new Set([...secretFighters, 'rebeccaUpgraded'])]; setSecretFighters(next); safeStorage.setItem('street-fight-secret-fighters', JSON.stringify(next)); setPick('rebeccaUpgraded'); setToast('☣️ רבקה המשודרגת נפתחה!'); }
              else if (entered === 'PIZZA-WHITE-ULTIMATE-4X7N-92QK') { const next = [...new Set([...secretFighters, 'pizzaWhite'])]; setSecretFighters(next); safeStorage.setItem('street-fight-secret-fighters', JSON.stringify(next)); setPick('pizzaWhite'); setToast('🍕 פיצריות וויט נפתח!'); }
              else if (entered === 'STREET-PASS-ELITE-5N8Q-42ZR') { safeStorage.setItem('street-fight-premium-pass', 'true'); setPremiumPassUnlocked(true); setToast('🎟️ מסלול הפרימיום נפתח!'); }
              else setToast('קוד לא נכון. נסה שוב.');
              setSecretCode('');
            }}>פתח דמות סודית</button></div>
          </section>
        </>
      ) : room ? (
        <section className="match">
          <div className="matchHead">
            <div>
              <small>LIVE ARENA / {room.status === 'waiting' ? 'WAITING FOR RIVAL' : room.status === 'finished' ? 'MATCH OVER' : 'FIGHT!'}</small>
              <h1>{room.status === 'waiting' ? 'מחכים ליריב...' : room.status === 'finished' ? 'הקרב הסתיים' : 'יאללה מכות!'}</h1>
            </div>
            <button className="square" onClick={() => void subscribeCurrentRoom()}>↻</button>
          </div>

          {room.status === 'waiting' ? (
            <div className="waiting">
              <div className="bigIcon">◉</div>
              <h2>החדר מוכן</h2>
              <p>שלח את הקוד לחבר כדי להתחיל קרב</p>
              <button className="share" onClick={copyRoomCode}>{room.id}　▣</button>
              <small>פתחו את האתר במכשיר השני והצטרפו עם הקוד</small>
              <div className="waitingPlayer">
                <div className="avatar" style={{ background: characters.find(item => item.id === room.players[0].id)?.color }}>
                  <span>{characters.find(item => item.id === room.players[0].id)?.emoji}</span>
                </div>
                <b>{room.players[0].name} · PLAYER 1</b>
              </div>
            </div>
          ) : (
            <>
              <div className="gameFrame" onContextMenu={event => event.preventDefault()}>
                <div className="hud">
                  <div className="hudPlayer">
                    <b>{room.players[0].name}</b>
                    <div className="health"><i style={{ width: Math.max(0, room.players[0].hp / room.players[0].maxHp * 100) + '%', background: room.players[0].color }} /></div>
                    <small>{room.players[0].id === 'adminGuy' ? '∞ HP' : room.players[0].hp + ' HP'}</small>
                    <div className="ultMeter"><i style={{ width: room.players[0].charge + '%' }} /></div>
                  </div>
                  <div className="roundTag">{room.mode==='story'?'פרק '+room.storyEpisode:'ROUND 01'}<br /><b>VS</b></div>
                  <div className="hudPlayer">
                    <b>{room.players[1].name}</b>
                    <div className="health"><i style={{ width: Math.max(0, room.players[1].hp / room.players[1].maxHp * 100) + '%', background: room.players[1].color }} /></div>
                    <small>{room.players[1].id === 'adminGuy' ? '∞ HP' : room.players[1].hp + ' HP'}</small>
                    <div className="ultMeter"><i style={{ width: room.players[1].charge + '%' }} /></div>
                  </div>
                </div>
                <Arena room={room} mode={room.arena3d ? '3d' : arenaMode} playerIndex={playerIndex ?? 0} graphicsPreset={graphicsPreset} showFps={showFps} localMovementRef={localMovementRef} />
                {room.status === 'fighting' && <div className="mobileOverlayControls">
                  <div className="overlayJoystick" onPointerDown={startJoystick} onPointerMove={handleJoystickMove} onPointerUp={stopJoystick} onPointerCancel={stopJoystick} onLostPointerCapture={stopJoystick}><div className="joyBase"><div className="joyKnob" style={{ transform: 'translate(' + (stick.x * 29) + 'px, ' + (stick.y * 29) + 'px)' }} /></div></div>
                  <div className="overlayButtons">
                    {me?.id === 'didi' || me?.id === 'didiSecret' ? <><button className="punch" onPointerDown={() => void action('shoot')}>🔫<small>ירי</small></button><button className="kick" onPointerDown={() => void action('dodge')}>💨<small>התחמקות</small></button></> : <><button className="punch" onPointerDown={() => void action('attack')}>👊<small>אגרוף</small></button><button className="kick" onPointerDown={() => void action('kick')}>🦵<small>בעיטה</small></button></>} 
                    <button className="block" onPointerDown={() => void action('guard')}>🛡️<small>הגנה</small></button>
                    <button className="ultimate" disabled={me?.id !== 'bibi' && me?.id !== 'goku' && me?.id !== 'franklinPlus' && ((me?.charge || 0) < (selected?.cost ?? 100) || lemonActive)} onPointerDown={() => { if (me?.id === 'franklin' || me?.id === 'franklinPlus' || me?.id === 'jeffrey' || me?.id === 'jeffreySecret' || me?.id === 'kim' || me?.id === 'kimSecret' || me?.id === 'gokuNormal' || me?.id === 'sonGoku' || me?.id === 'adminGuy') { try { const soundPath = me.id.startsWith('jeffrey') ? '/resources/jeffrey-ultimate.mp3' : me.id.startsWith('kim') ? '/resources/kim-ultimate.mp3' : me.id === 'gokuNormal' || me.id === 'sonGoku' ? '/resources/goku-ultimate.mp3' : me.id === 'adminGuy' ? '/resources/admin-guy-ultimate.mp3' : '/resources/franklin-ultimate.mp3'; const sound = new Audio(soundPath); sound.volume = 0.75; void sound.play(); } catch {} } void action('ultimate'); }}>⚡<small>אולטימייט</small><em>{me?.charge || 0}%</em></button>
                  </div>
                </div>}
                {introVideo && <div className="introOverlay"><video src={introVideo} autoPlay playsInline onEnded={() => setIntroVideo('')} /><button onClick={() => setIntroVideo('')}>דלג</button></div>}

                {room.status === 'finished' && <div className="winBanner">🏆 {room.winner} ניצח!</div>}
                {room.status === 'finished' && (room.mode === 'bot' || room.mode === 'boss') && room.winner === me?.name && <div className="secretUnlock"><b>⭐ קיבלת {room.rewardXp || (room.mode === 'boss' ? 50 : 25)} XP על הניצחון!</b><p>אפשר להשתמש ב־XP כדי לשדרג חיים או נזק בלובי.</p></div>}
                {room.status === 'finished' && room.mode === 'worldBot' && room.winner === me?.name && room.rewardCredits && <div className="secretUnlock worldCreditReward"><b>◈ קיבלת {room.rewardCredits} Neon Credits!</b><p>הקרדיטים נשמרו בארנק של עולם ה־3D.</p></div>}
                {room.status === 'finished' && chestReady && <div className="secretUnlock"><small>🏴‍☠️ VICTORY REWARD</small><h2>תיבת הניצחון שלך!</h2><p>תיבת ניצחון היא פרס קוסמטי בלבד. Pirate Tokens אפשר לקנות בלובי ב־5,000 XP.</p><img className="pirateChestArt" src="/resources/pirate-chest.png" alt="תיבת הניצחון" /><button className="primary" onClick={openVictoryChest}>🎁 לחץ לפתוח את התיבה!</button></div>
                }{room.status === 'finished' && chestResult && <div className="secretUnlock"><p>{chestResult}</p>{pirateTokens > 0 && <button onClick={unlockLastSecret}>🏴‍☠️ השתמש בטוקן ופתח את {characters.find(c => c.id === lastPlayedCharacter)?.name || 'הדמות האחרונה'} הסודית</button>}</div>}
              </div>

              {room.status === 'fighting' && (
                <div className="gameControls desktopControls">
                  <div className="movement">
                    <div className="movementTitle"><b>ג׳ויסטיק</b><small>גרור כדי לזוז</small></div>
                    <div
                      className="joystick"
                      onPointerDown={startJoystick}
                      onPointerMove={handleJoystickMove}
                      onPointerUp={stopJoystick}
                      onPointerCancel={stopJoystick}
                      onLostPointerCapture={stopJoystick}
                    >
                      <div className="joyBase"><div className="joyKnob" style={{ transform: 'translate(' + (stick.x * 29) + 'px, ' + (stick.y * 29) + 'px)' }} /></div>
                    </div>
                  </div>

                  <div className="combatButtons">
                    {me?.id === 'didi' || me?.id === 'didiSecret' ? <><button className="punch" onPointerDown={() => void action('shoot')}>🔫<small>ירי</small></button><button className="kick" onPointerDown={() => void action('dodge')}>💨<small>התחמקות</small></button></> : <><button className="punch" onPointerDown={() => void action('attack')}>👊<small>אגרוף</small></button><button className="kick" onPointerDown={() => void action('kick')}>🦵<small>בעיטה</small></button></>} 
                    <button className="block" onPointerDown={() => void action('guard')}>🛡️<small>הגנה</small></button>
                    <button className="ultimate" disabled={me?.id !== 'bibi' && me?.id !== 'goku' && me?.id !== 'franklinPlus' && ((me?.charge || 0) < (selected?.cost ?? 100) || lemonActive)} onPointerDown={() => { if (me?.id === 'franklin' || me?.id === 'franklinPlus' || me?.id === 'jeffrey' || me?.id === 'jeffreySecret' || me?.id === 'kim' || me?.id === 'kimSecret' || me?.id === 'gokuNormal' || me?.id === 'sonGoku' || me?.id === 'adminGuy') { try { const soundPath = me.id.startsWith('jeffrey') ? '/resources/jeffrey-ultimate.mp3' : me.id.startsWith('kim') ? '/resources/kim-ultimate.mp3' : me.id === 'gokuNormal' || me.id === 'sonGoku' ? '/resources/goku-ultimate.mp3' : me.id === 'adminGuy' ? '/resources/admin-guy-ultimate.mp3' : '/resources/franklin-ultimate.mp3'; const sound = new Audio(soundPath); sound.volume = 0.75; void sound.play(); } catch {} } void action('ultimate'); }}>
                      ⚡<small>אולטימייט</small><em>{me?.charge || 0}%</em>
                    </button>
                  </div>
                </div>
              )}

              <div className="combatInfo">
                <div className="feed"><small>COMBAT FEED</small><p>{room.log.slice(-3).reverse().join('　•　')}</p></div>
                <div className="currentFighters">
                  <span>{me?.name || 'אתה'}</span><b>VS</b><span>{opponent?.name || 'יריב'}</span>
                </div>
              </div>
              {room.status==='finished'&&room.mode==='story'&&<button className="primary rematch" onClick={finishStoryEpisode}>{room.winner===room.players[0]?.name?'המשך לסיפור ←':'חזרה לפרקים'}</button>}
              {room.status==='finished'&&room.mode!=='story'&&<button className="primary rematch" onClick={rematch}>↻ קרב חוזר</button>}
            </>
          )}

          {errorMessage && <div className="error">{errorMessage}</div>}
          {toast && <div className="toast">{toast}</div>}
          <button className="back" onClick={() => { if(room?.mode==='story'){setRoom(null);roomRef.current=null;setPlayerIndex(null);setStoryOpen(true);}else{const returnToWorld=room?.arena3d===true;setRoom(null);roomRef.current=null;setPlayerIndex(null);if(returnToWorld)setWorld3DOpen(true);}setErrorMessage(''); }}>← {room?.mode==='story'?'חזרה לסיפור':'חזרה ללובי'}</button>
        </section>
      ) : null}

      {!room && !world3DOpen && <section className="panel livePlayersPanel">
        <div className="sectionHead"><div><small>03 / PLAYERS ONLINE</small><h2>שחקנים מחוברים עכשיו</h2></div><b>{livePlayers.length} ONLINE</b></div>
        <p className="hint">שלח הזמנה לשחקן שמחובר. כשהוא יאשר, הקרב יתחיל אוטומטית אצל שניכם.</p>
        {liveNotice&&<p className="adminMessage">{liveNotice}</p>}
        {liveInvites.filter(item=>item.toId===liveClientId&&item.status==='pending').map(item=><div className="liveInvite" key={item.id}>
          <div><b>⚔ {item.fromName}</b><small>מזמין אותך לקרב!</small></div>
          <button disabled={liveBusy} onClick={()=>void respondToLiveInvite(item.id,true)}>קבל</button>
          <button className="liveDecline" disabled={liveBusy} onClick={()=>void respondToLiveInvite(item.id,false)}>דחה</button>
        </div>)}
        {liveInvites.some(item=>item.fromId===liveClientId&&item.status==='pending')&&<p className="hint">⏳ ההזמנה שלך נשלחה ומחכה לאישור...</p>}
        {livePlayers.length===0?<div className="liveEmpty">אין כרגע שחקנים זמינים בלובי. השאר את המשחק פתוח וחברים יופיעו כאן כשהם יתחברו.</div>:livePlayers.map(player=><div className="livePlayerRow" key={player.clientId}>
          <div><span className="liveDot"/> <b>{player.nickname}</b><small>מחובר עכשיו</small></div>
          <button disabled={liveBusy||liveInvites.some(item=>item.fromId===liveClientId&&item.toId===player.clientId&&item.status==='pending')} onClick={()=>void inviteLivePlayer(player.clientId)}>{liveInvites.some(item=>item.fromId===liveClientId&&item.toId===player.clientId&&item.status==='pending')?'נשלח ✓':'הזמן לקרב'}</button>
        </div>)}
      </section>}

      {!room && !world3DOpen && <section className="secretUnlock feedbackPanel">
        <small>💬 PLAYER FEEDBACK / IDEAS</small>
        <h2>יש לך רעיון? מצאת תקלה?</h2>
        <p>שלח לי הודעה ישירות מתוך המשחק. אפשר להציע דמויות, יכולות, מצבי משחק או לדווח על באגים.</p>
        <label className="settingsLabel">סוג ההודעה</label>
        <select value={feedbackCategory} onChange={event => setFeedbackCategory(event.target.value as 'idea'|'bug'|'other')}>
          <option value="idea">💡 רעיון / הצעה</option>
          <option value="bug">🐛 דיווח על תקלה</option>
          <option value="other">💬 משהו אחר</option>
        </select>
        <textarea value={feedbackText} onChange={event => setFeedbackText(event.target.value.slice(0,800))} maxLength={800} rows={4} placeholder="כתוב כאן מה היית רוצה לשנות או להוסיף..." />
        <small>{feedbackText.length}/800</small>
        <button className="primary" style={{width:'100%',marginTop:10}} disabled={feedbackBusy||feedbackText.trim().length<5} onClick={()=>void submitFeedback()}>{feedbackBusy?'שולח...':'שלח משוב ✉️'}</button>
        {feedbackMessage&&<p className="adminMessage">{feedbackMessage}</p>}
        <small>המשוב נשלח למערכת המשחק ונראה רק למנהל.</small>
      </section>}

      {!room && !world3DOpen && <section className="secretUnlock adminPanel">
        <small>ADMIN / PRIVATE CONTROL</small><h2>ניהול שחקנים</h2>
        {!adminUnlocked ? <>
          <p>כניסה פרטית למנהל המשחק. הסיסמה נבדקת בשרת ואינה נשמרת בדפדפן.</p>
          <div className="adminLoginRow">
            <input type="password" value={adminKey} onChange={event=>setAdminKey(event.target.value)} placeholder="סיסמת מנהל" autoComplete="current-password" />
            <button disabled={adminBusy||!adminKey.trim()} onClick={()=>void loadAdminPlayers(adminKey,'')}>{adminBusy?'מתחבר...':'כניסת מנהל'}</button>
          </div>
        </> : <>
          <div className="adminToolbar">
            <input value={adminSearch} onChange={event=>setAdminSearch(event.target.value)} placeholder="חפש לפי שם או Player ID" />
            <button disabled={adminBusy} onClick={()=>void loadAdminPlayers()}>חפש / רענן</button>
            <button className="adminLogout" onClick={()=>{setAdminUnlocked(false);setAdminPlayers([]);setAdminSelectedId('');setAdminKey('');setAdminMessage('התנתקת מפאנל הניהול.');}}>התנתק</button>
          </div>
          <div className="adminWorkspace">
            <div className="adminPlayerList">
              {adminPlayers.map(player=><button key={player.id} className={adminSelectedId===player.id?'selected':''} onClick={()=>{setAdminSelectedId(player.id);setAdminNickname(player.nickname);}}>
                <b>{player.nickname}</b><small>{player.id}</small><span>{player.xp} XP</span>
              </button>)}
              {!adminPlayers.length&&<p>לא נמצאו חשבונות.</p>}
            </div>
            <div className="adminPlayerTools">
              {!selectedAdminPlayer ? <p>בחר שחקן מהרשימה כדי לנהל את החשבון שלו.</p> : <>
                <h3>{selectedAdminPlayer.nickname}</h3><small className="adminPlayerId">{selectedAdminPlayer.id}</small>
                <label>שינוי כינוי</label>
                <div className="adminActionRow"><input value={adminNickname} onChange={event=>setAdminNickname(event.target.value)} maxLength={20}/><button disabled={adminBusy} onClick={()=>void adminUpdate('nickname',{nickname:adminNickname})}>שמור</button></div>
                <label>XP</label>
                <div className="adminActionRow"><button disabled={adminBusy} onClick={()=>void adminUpdate('xp',{amount:100})}>+100 XP</button><button disabled={adminBusy} onClick={()=>void adminUpdate('xp',{amount:-100})}>−100 XP</button></div>
                <label>דמויות מיוחדות בחשבון</label>
                <div className="adminActionRow"><select value={adminCharacterId} onChange={event=>setAdminCharacterId(event.target.value)}>{characters.map(character=><option key={character.id} value={character.id}>{character.name}</option>)}</select></div>
                <div className="adminActionRow"><button disabled={adminBusy} onClick={()=>void adminUpdate('character',{characterId:adminCharacterId,owned:true})}>תן דמות</button><button className="adminDanger" disabled={adminBusy} onClick={()=>void adminUpdate('character',{characterId:adminCharacterId,owned:false})}>הסר דמות</button></div>
                <p className="adminOwned">דמויות פתוחות: {selectedAdminPlayer.unlockedCharacters.length?selectedAdminPlayer.unlockedCharacters.map(id=>characters.find(c=>c.id===id)?.name||id).join(' · '):'אין דמויות מיוחדות פתוחות'}</p>
                <label>ניהול סיפור · פרק 1</label>
                <p className="adminOwned">התקדמות שמורה: {selectedAdminPlayer.storyCompleted?.length ? `הושלמו ${selectedAdminPlayer.storyCompleted.length}/10 פרקים · פתוח פרק ${Math.min(10, selectedAdminPlayer.storyCompleted.length + 1)}` : 'הסיפור עדיין לא התחיל'}</p>
                <div className="adminActionRow"><select value={adminStoryEpisode} onChange={event=>setAdminStoryEpisode(Number(event.target.value))}>{Array.from({length:10},(_,i)=><option key={i+1} value={i+1}>העבר לתחילת פרק {i+1}</option>)}</select><button disabled={adminBusy} onClick={()=>void adminUpdate('story', {episode:adminStoryEpisode})}>שמור התקדמות</button></div>
                <button className="adminDanger" disabled={adminBusy} onClick={()=>void adminUpdate('story', {resetStory:true})}>אפס רק את הסיפור</button>
                <button className="adminDanger adminReset" disabled={adminBusy} onClick={()=>void adminUpdate('reset')}>אפס את כל ההתקדמות והדמויות המיוחדות</button>
              </>}
            </div>
          </div>
        </>}
        {adminUnlocked && <div className="adminFeedbackInbox">
          <div className="adminToolbar"><h3>💬 תיבת משובים ({adminFeedback.length})</h3><button disabled={feedbackAdminBusy} onClick={()=>void loadAdminFeedback()}>{feedbackAdminBusy?'טוען...':'רענן משובים'}</button></div>
          {!adminFeedback.length ? <p>עדיין לא נשלחו משובים.</p> : adminFeedback.map(item=><article key={item.id} className="adminFeedbackItem">
            <div className="adminFeedbackTop"><b>{item.category==='idea'?'💡 רעיון':item.category==='bug'?'🐛 תקלה':'💬 אחר'} · {item.nickname||'Guest'}</b><small>{new Date(item.createdAt).toLocaleString('he-IL')}</small></div>
            <p>{item.message}</p>
            <button disabled={feedbackAdminBusy} onClick={()=>void setFeedbackReviewed(item)}>{item.status==='reviewed'?'סמן כחדש':'✓ סמן כטופל'}</button>
          </article>)}
        </div>}
        {adminMessage&&<p className="adminMessage">{adminMessage}</p>}
      </section>}
      {toast && !room && !world3DOpen && <div className="toast">{toast}</div>}
      {!world3DOpen && <div className="maintenanceLauncher">
        <button onClick={() => { setMaintenancePanelOpen(value => !value); setMaintenanceMessage(''); }}>ניהול מצב תחזוקה</button>
        {maintenancePanelOpen && <div className="maintenanceLauncherPanel">
          <b>הפעלת מצב תחזוקה לכל השחקנים</b>
          <input value={maintenanceCode} onChange={event => setMaintenanceCode(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') submitMaintenanceCode(); }} placeholder="קוד מנהל" autoComplete="off" />
          <button disabled={maintenanceBusy || !maintenanceCode.trim()} onClick={submitMaintenanceCode}>{maintenanceBusy ? 'בודק...' : 'הפעלת מסך תחזוקה'}</button>
          {maintenanceMessage && <small>{maintenanceMessage}</small>}
        </div>}
      </div>}
      {world3DOpen && !room && <ThreeDWorld
        graphicsPreset={graphicsPreset}
        showFps={showFps}
        nickname={nickname}
        character={{ id: pick, name: characters.find(item => item.id === pick)?.name || 'שבותה', emoji: characters.find(item => item.id === pick)?.emoji || '⚔️', color: characters.find(item => item.id === pick)?.color || '#c8f35b', photo: characters.find(item => item.id === pick)?.photo }}
        credits={worldCredits} ownedItems={worldOwnedItems} equippedItems={worldEquippedItems}
        fighters={worldFighters}
        busy={busy} onBuy={buyWorldItem} onEquip={equipWorldItem} onStartFight={startWorldBot}
        onCreateRoom={() => void createRoom(true)} onJoinRoom={value => void joinRoom(true, value)} onExit={() => setWorld3DOpen(false)} onMaintenance={code => submitMaintenanceCode(code)}
      />}
      <footer><span>מכות רחוב © ARCADE LAB</span><span>זירת ארקייד תלת־ממדית • עובד בנייד</span></footer>
    </main>
  );
}
