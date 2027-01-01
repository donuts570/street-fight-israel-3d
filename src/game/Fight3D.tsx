// The 3D fight screen. Uses the colosseum arena from the original game
// (src/arena3d.ts) and the original server rules (backend/game.ts).
import { useEffect, useRef, useState } from 'react';
import { startArena3D } from '../arena3d';
import { characters, spritePaths, type Id } from '../data/fighters';
import { getRoom, sendAction, type Room } from './server';
import Joystick from './Joystick';

const ULT_SOUNDS: Partial<Record<string, string>> = {
  franklin: '/resources/franklin-ultimate.mp3', franklinPlus: '/resources/franklin-ultimate.mp3',
  jeffrey: '/resources/jeffrey-ultimate.mp3', jeffreySecret: '/resources/jeffrey-ultimate.mp3',
  kim: '/resources/kim-ultimate.mp3', kimSecret: '/resources/kim-ultimate.mp3',
  gokuNormal: '/resources/goku-ultimate.mp3', sonGoku: '/resources/goku-ultimate.mp3',
  adminGuy: '/resources/admin-guy-ultimate.mp3', gingerBrown: '/resources/mr-ginger-brown-ultimate.mp3',
  pizzaWhite: '/resources/pizza-white-ultimate.mp3',
  adolfDivanu: '/resources/adolf-divanu-ultimate-1.mp3',
  eladAir: 'https://app-c8q5qt.v2.appdeploy.ai/resources/elad-air-ultimate.mp3',
  eitanBurp: 'https://app-c8q5qt.v2.appdeploy.ai/resources/eitan-kufri-ofri-ultimate.mp3'
};
const NO_CHARGE_NEEDED = ['bibi', 'goku', 'franklinPlus', 'adminGuy'];

function play(path?: string) {
  if (!path) return;
  try { const a = new Audio(path); a.volume = 0.8; void a.play().catch(() => {}); } catch { /* ignore */ }
}

export default function Fight3D({ initialRoom, playerIndex, onExit }: { initialRoom: Room; playerIndex: 0 | 1; onExit: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const roomRef = useRef<Room>(initialRoom);
  const localPos = useRef<{ x: number; z: number; facing: number } | null>(null);
  const joy = useRef({ x: 0, y: 0 });
  const [room, setRoom] = useState<Room>(initialRoom);
  const [message, setMessage] = useState('');
  const isBotMode = !!initialRoom.mode && initialRoom.mode !== 'friend';
  const me = room.players[playerIndex];
  const rival = room.players[1 - playerIndex];
  const myId = (me?.id || 'shavuta') as Id;
  const baseId = myId.endsWith('Secret') ? myId.slice(0, -6) : myId;
  const isDidi = baseId === 'didi';
  const myInfo = characters.find(c => c.id === myId);

  function accept(next: Room | undefined) {
    if (!next) return;
    roomRef.current = next;
    setRoom(next);
  }

  // Draw the 3D arena.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    return startArena3D(canvas, () => {
      const current = roomRef.current;
      return current.players.map((p, i) => {
        const base = { ...p, photo: spritePaths[p.id as Id] || '' };
        if (i === playerIndex && localPos.current) return { ...base, x: localPos.current.x, z: localPos.current.z, facing: localPos.current.facing };
        return base;
      });
    }, () => playerIndex, 'high');
  }, [playerIndex]);

  // Keep the match state fresh: bot fights ask the server to let the bot act,
  // friend fights just read the latest room.
  useEffect(() => {
    let alive = true;
    let busy = false;
    const timer = window.setInterval(async () => {
      if (busy || !alive) return;
      const current = roomRef.current;
      if (current.status === 'finished' && isBotMode) return;
      busy = true;
      try {
        const next = isBotMode && current.status === 'fighting'
          ? await sendAction(current.id, 0, 'bot_tick')
          : await getRoom(current.id);
        if (alive) accept(next);
      } catch { /* a missed update is fine, the next one will catch up */ }
      busy = false;
    }, isBotMode ? 260 : 300);
    return () => { alive = false; window.clearInterval(timer); };
  }, [isBotMode]);

  // Movement: keyboard + joystick, predicted locally and sent to the server ~5 times a second.
  useEffect(() => {
    const keys = new Set<string>();
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (e.type === 'keyup') { keys.delete(k); return; }
      if (e.repeat) { keys.add(k); return; }
      keys.add(k);
      if (k === 'j') void act(isDidi ? 'shoot' : 'attack');
      if (k === 'k') void act(isDidi ? 'dodge' : 'kick');
      if (k === 'l') void act('guard');
      if (k === ' ') { e.preventDefault(); void act('jump'); }
      if (k === 'u') void act('ultimate');
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    let raf = 0; let last = performance.now(); let lastSent = 0; let sending = false; let wasMoving = false;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const current = roomRef.current;
      const self = current.players[playerIndex];
      let ix = joy.current.x, iy = joy.current.y;
      if (keys.has('w') || keys.has('arrowup')) iy -= 1;
      if (keys.has('s') || keys.has('arrowdown')) iy += 1;
      if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
      if (keys.has('d') || keys.has('arrowright')) ix += 1;
      const moving = Math.hypot(ix, iy) > 0.1 && current.status === 'fighting' && !!self;
      if (moving && self) {
        // Same movement rules as the original 3D arena: the camera sits behind you.
        const forwardZ = playerIndex === 0 ? -1 : 1;
        let mx = -forwardZ * ix, mz = forwardZ * -iy;
        const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
        const speed = baseId === 'daniel' ? 0.45 : baseId === 'kim' ? 0.38 : 0.36;
        const from = localPos.current || { x: self.x ?? 0.5, z: self.z ?? (playerIndex === 0 ? 0.76 : 0.24), facing: self.facing ?? 1 };
        const x = Math.max(0.08, Math.min(0.92, from.x + mx * speed * dt));
        const z = Math.max(0.08, Math.min(0.92, from.z + mz * speed * dt));
        const facing = Math.abs(mx) > 0.08 ? (mx > 0 ? 1 : -1) : from.facing;
        localPos.current = { x, z, facing };
      }
      if ((moving || wasMoving) && !sending && now - lastSent > 180 && localPos.current) {
        lastSent = now; sending = true;
        const p = localPos.current;
        sendAction(current.id, playerIndex, 'move', { x: p.x, z: p.z, facing: p.facing, pose: moving ? 'walk' : 'idle' })
          .then(next => { if (!moving) localPos.current = null; accept(next); })
          .catch(() => {})
          .finally(() => { sending = false; });
        wasMoving = moving;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerIndex, isDidi, baseId]);

  // Give the win rewards once per match, into the same wallet the old game uses.
  const rewarded = useRef('');
  useEffect(() => {
    if (room.status !== 'finished' || room.winner !== me?.name) return;
    const key = room.id + ':' + room.log.join('|').length;
    if (rewarded.current === key) return;
    rewarded.current = key;
    try {
      if (room.rewardXp) localStorage.setItem('street-fight-bot-xp', String(Number(localStorage.getItem('street-fight-bot-xp') || 0) + room.rewardXp));
      if (room.rewardCredits) localStorage.setItem('street-fight-world-credits', String(Number(localStorage.getItem('street-fight-world-credits') ?? 140) + room.rewardCredits));
    } catch { /* storage blocked */ }
  }, [room.status, room.winner, room.id, room.rewardXp, room.rewardCredits, room.log, me?.name]);

  async function act(action: string) {
    const current = roomRef.current;
    if (action === 'ultimate') play(ULT_SOUNDS[current.players[playerIndex]?.id || '']);
    if (action === 'attack' && baseId === 'adolfDivanu') play('/resources/adolf-divanu-attack.mp3');
    try {
      accept(await sendAction(current.id, playerIndex, action));
      setMessage('');
    } catch (e: any) {
      if (e?.message !== 'ROOM_CONFLICT') setMessage(e?.message || 'משהו השתבש');
    }
  }

  async function rematch() {
    localPos.current = null;
    try { accept(await sendAction(roomRef.current.id, playerIndex, 'reset')); } catch (e: any) { setMessage(e?.message || ''); }
  }

  const cost = myInfo?.cost ?? 100;
  const ultReady = NO_CHARGE_NEEDED.includes(myId) || (me?.charge || 0) >= cost;
  const iWon = room.status === 'finished' && room.winner === me?.name;

  return (
    <div className="fight3d" dir="rtl">
      <canvas ref={canvasRef} className="sfScene" />

      <div className="sfHud">
        {[me, rival].map((p, i) => p ? (
          <div key={i} className={'hpCard ' + (i === 0 ? 'mine' : 'theirs')}>
            <img src={spritePaths[p.id as Id]} alt="" />
            <div className="hpInfo">
              <b>{p.name}</b>
              <div className="bar"><span style={{ width: Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100)) + '%', background: p.color }} /></div>
              <small>{p.hp.toLocaleString()} / {p.maxHp.toLocaleString()} HP · ⚡ {p.charge}%</small>
            </div>
          </div>
        ) : <div key={i} className="hpCard theirs sfWaiting">מחכים ליריב… קוד החדר: <b>{room.id}</b></div>)}
      </div>

      <div className="sfLog">{room.log.slice(-3).map((line, i) => <div key={i}>{line}</div>)}{message && <div className="sfErr">{message}</div>}</div>

      {room.status !== 'finished' && <button className="exitBtn" onClick={onExit}>⬅ ללובי</button>}

      {room.status !== 'finished' && (
        <>
          <Joystick onChange={(x, y) => { joy.current = { x, y }; }} />
          <div className="sfActions">
            <button className="bPunch" onPointerDown={() => void act(isDidi ? 'shoot' : 'attack')}>{isDidi ? '🔫' : '👊'}<small>{isDidi ? 'ירי J' : 'אגרוף J'}</small></button>
            <button className="bKick" onPointerDown={() => void act(isDidi ? 'dodge' : 'kick')}>{isDidi ? '💨' : '🦵'}<small>{isDidi ? 'התחמקות K' : 'בעיטה K'}</small></button>
            <button className="bGuard" onPointerDown={() => void act('guard')}>🛡️<small>הגנה L</small></button>
            <button className="bJump" onPointerDown={() => void act('jump')}>⤴<small>קפיצה</small></button>
            <button className={'bUlt' + (ultReady ? ' ready' : '')} onPointerDown={() => void act('ultimate')}>⚡<small>אולטימייט U</small></button>
          </div>
        </>
      )}

      {room.status === 'finished' && (
        <div className="endCard">
          <h1>{room.winner === 'תיקו' ? '🤝 תיקו!' : iWon ? '🏆 ניצחת!' : '💀 הפסדת'}</h1>
          {iWon && room.rewardXp ? <p>קיבלת {room.rewardXp} XP</p> : null}
          {iWon && room.rewardCredits ? <p>קיבלת {room.rewardCredits} Neon Credits</p> : null}
          <div className="sfRow">
            <button className="sfPrimary" onClick={() => void rematch()}>🔁 עוד קרב</button>
            <button onClick={onExit}>⬅ חזרה ללובי</button>
          </div>
        </div>
      )}
    </div>
  );
}
