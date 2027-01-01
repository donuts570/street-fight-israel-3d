// Talks to the original game server (backend/game.ts). Nothing on the server changed.
import { api } from '../lib/appdeploy-client';
import type { Id } from '../data/fighters';
import { getNickname, getUpgrade } from '../data/unlocks';

export type Player = {
  id: string; name: string; nickname?: string; hp: number; maxHp: number; charge: number; color: string;
  x?: number; z?: number; facing?: number; pose?: string; guarding?: boolean; attackUntil?: number; ultUntil?: number; worldGear?: string[];
};
export type Room = {
  id: string; status: 'waiting' | 'fighting' | 'finished'; players: Player[]; log: string[]; winner?: string;
  updatedAt: number; mode?: 'bot' | 'boss' | 'friend' | 'story' | 'worldBot'; rewardXp?: number; rewardCredits?: number; arena3d?: boolean;
};
export type Difficulty = 'easy' | 'normal' | 'hard';

function equippedGear(): string[] {
  try { const v = JSON.parse(localStorage.getItem('street-fight-world-equipped-items') || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

function fighterBody(character: Id) {
  const up = getUpgrade(character);
  return { character, nickname: getNickname() || 'Player', hpLevel: up.hp, damageLevel: up.damage, worldGear: equippedGear(), arena3d: true };
}

export async function startBotFight(character: Id, opponent: Id, difficulty: Difficulty): Promise<Room> {
  const { data } = await api.post('/api/rooms/3d-bot', { ...fighterBody(character), opponent, difficulty });
  return data.room;
}
export async function startBossFight(character: Id): Promise<Room> {
  const { data } = await api.post('/api/rooms/boss', fighterBody(character));
  return { ...data.room, arena3d: true };
}
export async function createFriendRoom(character: Id): Promise<Room> {
  const { data } = await api.post('/api/rooms', fighterBody(character));
  return data.room;
}
export async function joinFriendRoom(code: string, character: Id): Promise<Room> {
  const { data } = await api.post('/api/rooms/join', { ...fighterBody(character), room_id: code.trim().toUpperCase() });
  return data.room;
}
export async function getRoom(id: string): Promise<Room> {
  const { data } = await api.get('/api/rooms/' + encodeURIComponent(id));
  return data.room;
}
export async function sendAction(roomId: string, playerIndex: number, action: string, extra: Record<string, unknown> = {}): Promise<Room> {
  const { data } = await api.post('/api/rooms/action', { room_id: roomId, player_index: playerIndex, action, ...extra });
  return data.room;
}
export async function maintenanceOn(): Promise<boolean> {
  try { const { data } = await api.get('/api/maintenance'); return data?.enabled === true; } catch { return false; }
}
