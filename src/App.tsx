// Street Fight Israel 3D — the game now starts in a 3D lobby.
// The old game screen is kept only as the "change character" room (src/legacy).
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { characters, spritePaths, type Id } from './data/fighters';
import { getPick, isUnlocked, redeemCode, unlockedFighters } from './data/unlocks';
import { startLobbyScene, type LobbyHandle, type Station, type StationId } from './game/lobbyScene';
import Fight3D from './game/Fight3D';
import Joystick from './game/Joystick';
import { createFriendRoom, joinFriendRoom, maintenanceOn, startBotFight, type Difficulty, type Room } from './game/server';

const LegacyCharacterMenu = lazy(() => import('./legacy/LegacyCharacterMenu'));

type Screen =
  | { kind: 'lobby' }
  | { kind: 'fight'; room: Room; playerIndex: 0 | 1 }
  | { kind: 'locker' };

export default function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'lobby' });
  const [maintenance, setMaintenance] = useState(false);

  useEffect(() => { void maintenanceOn().then(setMaintenance); }, []);

  // While the server is in maintenance mode, show the original maintenance screen.
  if (maintenance) return <Suspense fallback={<Loading />}><LegacyCharacterMenu /></Suspense>;

  if (screen.kind === 'fight') {
    return <Fight3D key={screen.room.id} initialRoom={screen.room} playerIndex={screen.playerIndex} onExit={() => setScreen({ kind: 'lobby' })} />;
  }
  if (screen.kind === 'locker') {
    return (
      <Suspense fallback={<Loading />}>
        <LegacyCharacterMenu onExit={() => setScreen({ kind: 'lobby' })} />
      </Suspense>
    );
  }
  return <Lobby onFight={(room, playerIndex) => setScreen({ kind: 'fight', room, playerIndex })} onLocker={() => setScreen({ kind: 'locker' })} />;
}

function Loading() {
  return <div className="sfLoading">טוען…</div>;
}

function statuesFor(pick: Id) {
  return unlockedFighters().filter(c => c.id !== pick).map(c => ({ photo: spritePaths[c.id] || c.photo || '', color: c.color, name: c.name }));
}

function Lobby({ onFight, onLocker }: { onFight: (room: Room, playerIndex: 0 | 1) => void; onLocker: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handle = useRef<LobbyHandle | null>(null);
  const [near, setNear] = useState<Station | null>(null);
  const [panel, setPanel] = useState<StationId | null>(null);
  const [pick, setPickState] = useState<Id>(getPick());
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const fighter = characters.find(c => c.id === pick) || characters[0];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const h = startLobbyScene(canvas, setNear);
    handle.current = h;
    h.setStatues(statuesFor(pick));
    h.setFighter(spritePaths[pick] || fighter.photo || '', fighter.color, fighter.name);
    return () => { h.dispose(); handle.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    handle.current?.setFighter(spritePaths[pick] || fighter.photo || '', fighter.color, fighter.name);
    handle.current?.setStatues(statuesFor(pick));
  }, [pick, fighter]);

  // Press E to use the station you are standing on. Esc closes a panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key.toLowerCase() === 'e' && near && !panel) openStation(near.id);
      if (e.key === 'Escape') setPanel(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function openStation(id: StationId) {
    handle.current?.setInput(0, 0);
    if (id === 'locker') { onLocker(); return; }
    setPanel(id);
  }

  function showToast(text: string) {
    setToast(text);
    window.setTimeout(() => setToast(t => (t === text ? '' : t)), 2600);
  }

  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try { await task(); } catch (e: any) { showToast(e?.message || 'משהו השתבש, נסה שוב'); }
    setBusy(false);
  }

  return (
    <div className="lobby3d" dir="rtl">
      <canvas ref={canvasRef} className="sfScene" />

      <header className="lobbyTop">
        <div className="logo">מכות רחוב <span>3D</span></div>
        <button className="myFighter" onClick={onLocker} title="החלפת דמות">
          <img src={spritePaths[pick] || fighter.photo} alt="" />
          <span><b>{fighter.name}</b><small>{fighter.hp} HP · {fighter.attack} נזק</small></span>
        </button>
      </header>

      <div className="sfHint">🕹️ זוז עם W A S D או הג׳ויסטיק · עמוד על עיגול זוהר ולחץ <b>E</b></div>

      {near && !panel && (
        <button className="stationPrompt" style={{ borderColor: '#' + near.color.toString(16).padStart(6, '0') }} onClick={() => openStation(near.id)}>
          <b>{near.title}</b><small>{near.subtitle}</small><em>לחץ E או כאן</em>
        </button>
      )}

      {!panel && <Joystick onChange={(x, y) => handle.current?.setInput(x, y)} />}

      {panel === 'fight' && (
        <BotPanel
          pick={pick}
          busy={busy}
          onClose={() => setPanel(null)}
          onStart={(opponent, difficulty) => run(async () => {
            const room = await startBotFight(pick, opponent, difficulty);
            onFight(room, 0);
          })}
        />
      )}

      {panel === 'friends' && (
        <FriendsPanel
          busy={busy}
          onClose={() => setPanel(null)}
          onCreate={() => run(async () => onFight(await createFriendRoom(pick), 0))}
          onJoin={code => run(async () => onFight(await joinFriendRoom(code, pick), 1))}
        />
      )}

      {panel === 'codes' && (
        <CodesPanel
          onClose={() => setPanel(null)}
          onRedeem={code => {
            const result = redeemCode(code);
            showToast(result.message);
            if (result.fighter) setPickState(result.fighter);
            return result.ok;
          }}
        />
      )}

      {toast && <div className="sfToast">{toast}</div>}
    </div>
  );
}

function Panel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="sfPanelBack" onClick={onClose}>
      <div className="sfPanel" onClick={e => e.stopPropagation()}>
        <div className="sfPanelHead"><h2>{title}</h2><button onClick={onClose}>✕</button></div>
        {children}
      </div>
    </div>
  );
}

const NORMAL_OPPONENTS: Id[] = ['shavuta', 'asif', 'daniel', 'decohen', 'gokuNormal', 'franklin', 'jeffrey', 'didi', 'kim', 'rebecca'];
function isSpecial(id: string) {
  const c = characters.find(x => x.id === id);
  return !!c && (/SECRET|BOSS/i.test(c.role) || ['robot', 'eladAir', 'eitanBurp'].includes(id));
}

function BotPanel({ pick, busy, onClose, onStart }: { pick: Id; busy: boolean; onClose: () => void; onStart: (opponent: Id, difficulty: Difficulty) => void }) {
  // Same server rule as before: a secret/special fighter can only fight secret/special fighters.
  const pickIsSpecial = isSpecial(pick);
  const pool: Id[] = pickIsSpecial ? characters.filter(c => isSpecial(c.id)).map(c => c.id) : NORMAL_OPPONENTS;
  const [opponent, setOpponent] = useState<Id>(pool.find(id => id !== pick) || pool[0]);
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  return (
    <Panel title="⚔️ זירת הקרב" onClose={onClose}>
      <p className="sfMuted">בחר יריב. הקרב מתחיל בזירה התלת־ממדית.</p>
      <div className="sfGrid">
        {pool.map(id => {
          const c = characters.find(x => x.id === id)!;
          return (
            <button key={id} className={'sfCard' + (opponent === id ? ' sel' : '')} onClick={() => setOpponent(id)} style={{ borderColor: c.color }}>
              <img src={spritePaths[id] || c.photo} alt="" /><span>{c.name}</span>
            </button>
          );
        })}
        {!pickIsSpecial && (
          <button className={'sfCard sfBoss' + (opponent === 'robot' ? ' sel' : '')} onClick={() => setOpponent('robot')}>
            <img src={spritePaths.robot} alt="" /><span>☠️ הרובוט הסודי (בוס)</span>
          </button>
        )}
      </div>
      {(
        <div className="sfSeg">
          {(['easy', 'normal', 'hard'] as Difficulty[]).map(d => (
            <button key={d} className={difficulty === d ? 'sel' : ''} onClick={() => setDifficulty(d)}>{d === 'easy' ? 'קל' : d === 'normal' ? 'רגיל' : 'קשה'}</button>
          ))}
        </div>
      )}
      <button className="sfPrimary sfBig" disabled={busy} onClick={() => onStart(opponent, difficulty)}>{busy ? 'נכנסים…' : '🔥 יאללה לקרב!'}</button>
    </Panel>
  );
}

function FriendsPanel({ busy, onClose, onCreate, onJoin }: { busy: boolean; onClose: () => void; onCreate: () => void; onJoin: (code: string) => void }) {
  const [code, setCode] = useState('');
  return (
    <Panel title="👥 קרב עם חבר" onClose={onClose}>
      <button className="sfPrimary sfBig" disabled={busy} onClick={onCreate}>➕ צור חדר חדש</button>
      <p className="sfMuted">תקבל קוד חדר — שלח אותו לחבר.</p>
      <div className="sfOr">או</div>
      <div className="sfRow">
        <input value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="קוד חדר" maxLength={6} dir="ltr" />
        <button className="sfPrimary" disabled={busy || code.trim().length < 4} onClick={() => onJoin(code)}>הצטרף</button>
      </div>
    </Panel>
  );
}

function CodesPanel({ onClose, onRedeem }: { onClose: () => void; onRedeem: (code: string) => boolean }) {
  const [code, setCode] = useState('');
  const [shake, setShake] = useState(false);
  const secretsOpen = characters.filter(c => isSpecial(c.id) && isUnlocked(c.id)).length;
  const secretsAll = characters.filter(c => isSpecial(c.id)).length;
  const submit = () => {
    if (onRedeem(code)) setCode('');
    else { setShake(true); window.setTimeout(() => setShake(false), 400); }
  };
  return (
    <Panel title="🔐 מסוף קודים" onClose={onClose}>
      <p className="sfMuted">יש לך קוד סודי? הקלד אותו כאן. פתחת {secretsOpen} מתוך {secretsAll} דמויות מיוחדות.</p>
      <div className={'sfRow' + (shake ? ' sfShake' : '')}>
        <input value={code} onChange={e => setCode(e.target.value)} placeholder="הכנס קוד סודי" maxLength={60} dir="ltr" onKeyDown={e => { if (e.key === 'Enter') submit(); }} />
        <button className="sfPrimary" onClick={submit}>פתח</button>
      </div>
    </Panel>
  );
}
