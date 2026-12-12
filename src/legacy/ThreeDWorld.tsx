import { useEffect, useRef, useState } from 'react';
import { startLobby3D, type GraphicsPreset, type LobbyWorldState, type WorldAnchors } from '../arena3d';
import { getWorldShopStock, worldShopCatalog, type WorldShopItem } from '../world3d-data';

export type WorldFighterChoice = { id: string; name: string; emoji: string; color: string; photo?: string; special?: boolean; unlocked?: boolean };
type Difficulty = 'easy' | 'normal' | 'hard';
type Panel = 'shop' | 'arena' | 'multiplayer' | null;

type Props = {
  graphicsPreset?: GraphicsPreset;
  showFps?: boolean;
  nickname: string;
  character: WorldFighterChoice;
  credits: number;
  ownedItems: string[];
  equippedItems: string[];
  fighters: WorldFighterChoice[];
  busy?: boolean;
  onBuy: (item: WorldShopItem) => void;
  onEquip: (item: WorldShopItem) => void;
  onStartFight: (character: string, opponent: string, difficulty: Difficulty) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onExit: () => void;
  onMaintenance: (code: string) => Promise<string>;
};

const spots = [
  { id: 'shop' as const, x: -20, z: -8, title: 'NEON MARKET', subtitle: 'חנות ציוד', accent: '#5ee7ff', action: 'כניסה לחנות' },
  { id: 'arena' as const, x: 20, z: -8, title: 'NEON ARENA', subtitle: 'זירת אתגרים', accent: '#ffb76b', action: 'בחירת יריב' },
  { id: 'multiplayer' as const, x: 0, z: -35, title: 'ONLINE ARENA', subtitle: 'זירת מולטיפלייר', accent: '#b98aff', action: 'כניסה למולטיפלייר' }
];

export default function ThreeDWorld(props: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const worldRef = useRef<LobbyWorldState>({ x: 0, z: 17, heading: 0, color: props.character.color, moving: false, gear: props.equippedItems, photo: props.character.photo });
  const keysRef = useRef(new Set<string>());
  const touchRef = useRef({ x: 0, y: 0 });
  const [joystick, setJoystick] = useState({x:0,y:0});
  const [maintenanceOpen, setMaintenanceOpen] = useState(false);
  const [maintenanceCode, setMaintenanceCode] = useState('');
  const [maintenanceMessage, setMaintenanceMessage] = useState('');
  const [maintenanceBusy, setMaintenanceBusy] = useState(false);
  const nearbyRef = useRef<string | null>(null);
  const [nearby, setNearby] = useState<string | null>(null);
  const [anchors, setAnchors] = useState<WorldAnchors | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [arenaSetupOpen, setArenaSetupOpen] = useState(false);
  const [arenaSetupStep, setArenaSetupStep] = useState<'fighter' | 'opponent'>('fighter');
  const [selectedFighter, setSelectedFighter] = useState(
    props.fighters.find(item => item.id === props.character.id && item.unlocked)?.id
      || props.fighters.find(item => item.unlocked)?.id
      || props.character.id
  );
  const [opponent, setOpponent] = useState(props.fighters.find(item => item.id === 'robot')?.id || props.fighters.find(item => item.special)?.id || props.fighters[0]?.id || 'shavuta');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [roomCode, setRoomCode] = useState('');
  const [clock, setClock] = useState(Date.now());
  const [fps, setFps] = useState(0);

  worldRef.current.color = props.character.color;
  worldRef.current.gear = props.equippedItems;
  worldRef.current.photo = props.character.photo;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const stopRender = startLobby3D(canvas, () => worldRef.current, next => setAnchors(next), props.graphicsPreset || 'medium', props.showFps ? setFps : undefined);
    let raf = 0;
    let previous = performance.now();
    let lastHud = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - previous) / 1000);
      previous = now;
      const keys = keysRef.current;
      const keyboardX = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
      const keyboardY = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
      const inputX = Math.max(-1, Math.min(1, keyboardX + touchRef.current.x));
      const inputY = Math.max(-1, Math.min(1, keyboardY + touchRef.current.y));
      const length = Math.hypot(inputX, inputY);
      worldRef.current.moving = length > 0.08;
      if (length > 0.08) {
        const dx = inputX / Math.max(1, length), dz = inputY / Math.max(1, length);
        worldRef.current.x = Math.max(-47, Math.min(47, worldRef.current.x + dx * 9.0 * dt));
        worldRef.current.z = Math.max(-55, Math.min(42, worldRef.current.z + dz * 9.0 * dt));
        worldRef.current.heading = Math.atan2(dx, -dz);
      }
      const closest = spots
        .map(spot => ({ ...spot, distance: Math.hypot(worldRef.current.x - spot.x, worldRef.current.z - spot.z) }))
        .sort((a, b) => a.distance - b.distance)[0];
      const nextNearby = closest && closest.distance < 11.5 ? closest.id : null;
      if (now - lastHud > 120) {
        if (nextNearby !== nearbyRef.current) {
          nearbyRef.current = nextNearby;
          setNearby(nextNearby);
        }
        lastHud = now;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
      if (key === 'escape') { setArenaSetupOpen(false); setPanel(null); return; }
      const target = event.target as HTMLElement | null;
      const isTyping = !!target?.closest('input, textarea, select, [contenteditable="true"]');
      if (isTyping) return;
      if ((key === 'e' || key === 'enter') && !event.repeat && nearbyRef.current) {
        if (nearbyRef.current === 'arena') {
          const initial = props.fighters.find(item => item.id === props.character.id && item.unlocked) || props.fighters.find(item => item.unlocked);
          if (initial) setSelectedFighter(initial.id);
          setArenaSetupStep('fighter');
          setArenaSetupOpen(true);
          setPanel(null);
        } else {
          setPanel(nearbyRef.current as Panel);
        }
        return;
      }
      if (['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(key)) keysRef.current.add(key);
    };
    const onKeyUp = (event: KeyboardEvent) => keysRef.current.delete(event.key.toLowerCase());
    const clearMovement = () => { keysRef.current.clear(); touchRef.current = { x: 0, y: 0 }; worldRef.current.moving = false; setJoystick({ x: 0, y: 0 }); };
    const onVisibility = () => { if (document.hidden) clearMovement(); };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearMovement);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      stopRender();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearMovement);
      document.removeEventListener('visibilitychange', onVisibility);
      keysRef.current.clear();
    };
  }, [props.graphicsPreset, props.showFps]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const stock = getWorldShopStock(Math.floor(clock / 300000));
  const nextRestockAt = (Math.floor(clock / 300000) + 1) * 300000;
  const restockSeconds = Math.max(0, Math.ceil((nextRestockAt - clock) / 1000));
  const restockLabel = Math.floor(restockSeconds / 60) + ':' + String(restockSeconds % 60).padStart(2, '0');
  const nearSpot = spots.find(spot => spot.id === nearby);
  const availablePlayerFighters = props.fighters.filter(fighter => fighter.unlocked);
  const selectedPlayerFighter = props.fighters.find(fighter => fighter.id === selectedFighter);
  const compatibleOpponents = props.fighters.filter(fighter => !selectedPlayerFighter?.special || fighter.special);
  const panelAnchor = panel ? anchors?.[panel] : null;
  const panelWidth = Math.min(820, window.innerWidth - 28);
  const panelHalf = panelWidth / 2;
  const panelLeft = panelAnchor?.visible ? Math.max(panelHalf + 14, Math.min(window.innerWidth - panelHalf - 14, panelAnchor.panelX)) : window.innerWidth / 2;
  const panelTop = panelAnchor?.visible ? Math.max(window.innerHeight * 0.56 + 20, Math.min(window.innerHeight - 28, panelAnchor.panelY)) : window.innerHeight * 0.78;

  const updateJoystick = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    const radius = rect.width * 0.34;
    const distance = Math.hypot(dx, dy);
    const scale = distance > radius ? radius / distance : 1;
    const x = dx * scale / radius, y = dy * scale / radius;
    touchRef.current = { x, y };
    setJoystick({ x: x * 28, y: y * 28 });
  };
  const stopJoystick = () => { touchRef.current = {x:0,y:0}; setJoystick({x:0,y:0}); };
  const submitWorldMaintenance = async () => {
    if (!maintenanceCode.trim() || maintenanceBusy) return;
    setMaintenanceBusy(true); setMaintenanceMessage('בודק קוד...');
    const message = await props.onMaintenance(maintenanceCode.trim());
    setMaintenanceMessage(message);
    setMaintenanceBusy(false);
    if (message.includes('הופעל')) { setMaintenanceCode(''); setMaintenanceOpen(false); }
  };


  return (
    <section className="world3dPage" dir="rtl">
      {props.showFps && <div className="worldFps" aria-live="off"><b>{fps}</b><span>FPS</span></div>}
      <canvas ref={canvasRef} className="world3dCanvas" aria-label="עולם תלת ממדי שאפשר ללכת בו" />
      <div className="world3dVignette" />
      <header className="world3dTopbar">
        <div><small>STREET FIGHTING · METAVERSE</small><b>NEON DISTRICT</b></div>
        <div className="worldWallet"><span>◈</span><b>{props.credits.toLocaleString('he-IL')}</b><small>NEON CREDITS</small></div>
        <button className="worldExit" onClick={props.onExit}>יציאה ✕</button>
      </header>
      <div className="world3dLabels" aria-hidden="true">
        {spots.map(spot => {
          const anchor = anchors?.[spot.id];
          return <div key={spot.id} className={'worldLandmark '+spot.id} style={{ '--landmark': spot.accent, left: anchor ? anchor.x : -500, top: anchor ? anchor.y : -500, opacity: anchor?.visible ? 1 : 0 } as React.CSSProperties}><b>{spot.title}</b><small>{spot.subtitle}</small></div>;
        })}
      </div>
      <div className="world3dHelp"><b>{props.character.emoji} {props.nickname || 'PLAYER'}</b><span>W A S D / חצים — תנועה</span><span>E — אינטראקציה</span></div>
      <div className="world3dControls">
        <div className="worldJoystick" onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); updateJoystick(event); }} onPointerMove={event => { if(event.buttons) updateJoystick(event); }} onPointerUp={stopJoystick} onPointerCancel={stopJoystick} onLostPointerCapture={stopJoystick}>
          <div className="worldJoystickRing"><div className="worldJoystickKnob" style={{transform:'translate('+joystick.x+'px,'+joystick.y+'px)'}} /></div>
        </div>
        <small>גרור כדי לזוז</small>
      </div>
      {nearSpot && !panel && (
        <div className="worldInteractPrompt">
          <small>INTERACTION AVAILABLE</small>
          <b>{nearSpot.subtitle}</b>
          <button onClick={() => {
            if (nearSpot.id === 'arena') {
              const initial = props.fighters.find(item => item.id === props.character.id && item.unlocked) || props.fighters.find(item => item.unlocked);
              if (initial) setSelectedFighter(initial.id);
              setArenaSetupStep('fighter');
              setArenaSetupOpen(true);
              setPanel(null);
            } else {
              setPanel(nearSpot.id);
            }
          }}>E · {nearSpot.action}</button>
        </div>
      )}
      <button className="worldMaintenanceOpen" onClick={() => setMaintenanceOpen(value => !value)}>⚙ סגירת המשחק</button>
      {maintenanceOpen && <div className="worldMaintenanceCard">
        <button className="worldModalClose" onClick={() => setMaintenanceOpen(false)}>✕</button>
        <b>הפעלת מצב תחזוקה</b><small>המשחק ייסגר לכל השחקנים עד שתפתח אותו שוב עם אותו קוד</small>
        <input value={maintenanceCode} onChange={event => setMaintenanceCode(event.target.value)} onKeyDown={event => {if(event.key==='Enter') void submitWorldMaintenance();}} placeholder="קוד מנהל" autoComplete="off" />
        <button disabled={maintenanceBusy || !maintenanceCode.trim()} onClick={() => void submitWorldMaintenance()}>{maintenanceBusy ? 'בודק...' : 'סגור את המשחק לכולם'}</button>
        {maintenanceMessage && <small>{maintenanceMessage}</small>}
      </div>}
      {arenaSetupOpen && <div className="worldArenaSetupPage" dir="rtl">
        <header className="worldArenaSetupHeader">
          <button onClick={() => setArenaSetupOpen(false)}>← חזרה לעולם</button>
          <div><small>NEON ARENA · COLOSSEUM MATCH</small><b>הכנת הקרב</b></div>
          <span>{arenaSetupStep === 'fighter' ? '1 / 2' : '2 / 2'}</span>
        </header>
        <section className="worldArenaSetupMain">
          {arenaSetupStep === 'fighter' ? <>
            <small className="worldEyebrow">STEP 1 · YOUR FIGHTER</small>
            <h1>בחר את הדמות שלך</h1>
            <p>בחר דמות שפתוחה בחשבון שלך. לאחר מכן תבחר את היריב שלך בזירה.</p>
            {availablePlayerFighters.length === 0 ? <div className="worldArenaEmpty">אין כרגע דמויות פתוחות לבחירה.</div> : <>
              <div className="worldArenaFighterGrid">
                {availablePlayerFighters.map(fighter => <button key={fighter.id} className={'worldArenaFighterCard '+(selectedFighter === fighter.id ? 'selected' : '')} onClick={() => {
                  setSelectedFighter(fighter.id);
                  const firstCompatible = props.fighters.find(item => !fighter.special || item.special);
                  if (firstCompatible) setOpponent(firstCompatible.id);
                }} style={{'--fighter-color':fighter.color} as React.CSSProperties}>
                  <span className="worldArenaFighterImage">{fighter.photo ? <img src={fighter.photo} alt={fighter.name} onError={event => { event.currentTarget.style.display='none'; }} /> : fighter.emoji}</span>
                  <b>{fighter.name}</b>
                  <small>{fighter.special ? 'SPECIAL / SECRET' : 'NORMAL FIGHTER'}</small>
                  {selectedFighter === fighter.id && <em>✓ נבחר</em>}
                </button>)}
              </div>
              <button className="worldMainAction" disabled={!selectedPlayerFighter || props.busy} onClick={() => {
                const first = props.fighters.find(item => !selectedPlayerFighter?.special || item.special);
                if (first && !compatibleOpponents.some(item => item.id === opponent)) setOpponent(first.id);
                setArenaSetupStep('opponent');
              }}>המשך לבחירת היריב ←</button>
            </>}
          </> : <>
            <small className="worldEyebrow">STEP 2 · CHOOSE YOUR OPPONENT</small>
            <h1>בחר נגד מי להילחם</h1>
            <div className="worldArenaSelectedLine">
              <span>{selectedPlayerFighter?.photo ? <img src={selectedPlayerFighter.photo} alt={selectedPlayerFighter.name}/> : selectedPlayerFighter?.emoji}</span>
              <div><small>הדמות שלך</small><b>{selectedPlayerFighter?.name}</b></div>
              <button onClick={() => setArenaSetupStep('fighter')}>שנה דמות</button>
            </div>
            <p>{selectedPlayerFighter?.special ? 'בחר יריב מהדמויות המיוחדות והסודיות בלבד.' : 'אפשר לבחור כל דמות במשחק — רגילה, מיוחדת או סודית.'}</p>
            <div className="worldArenaFighterGrid worldArenaOpponentGrid">
              {compatibleOpponents.map(fighter => <button key={fighter.id} className={'worldArenaFighterCard '+(opponent === fighter.id ? 'selected' : '')} onClick={() => setOpponent(fighter.id)} style={{'--fighter-color':fighter.color} as React.CSSProperties}>
                <span className="worldArenaFighterImage">{fighter.photo ? <img src={fighter.photo} alt={fighter.name} onError={event => { event.currentTarget.style.display='none'; }} /> : fighter.emoji}</span>
                <b>{fighter.name}</b>
                <small>{fighter.special ? 'SPECIAL / SECRET' : 'NORMAL FIGHTER'}</small>
                {opponent === fighter.id && <em>✓ נבחר</em>}
              </button>)}
            </div>
            <label className="worldLabel">רמת קושי</label>
            <div className="worldDifficulty">
              <button className={difficulty === 'easy' ? 'selected' : ''} onClick={() => setDifficulty('easy')}>קל <small>45 Credits</small></button>
              <button className={difficulty === 'normal' ? 'selected' : ''} onClick={() => setDifficulty('normal')}>רגיל <small>65 Credits</small></button>
              <button className={difficulty === 'hard' ? 'selected' : ''} onClick={() => setDifficulty('hard')}>קשה <small>90 Credits</small></button>
            </div>
            <button className="worldMainAction" disabled={props.busy || !selectedPlayerFighter || !opponent} onClick={() => props.onStartFight(selectedFighter, opponent, difficulty)}>התחל קרב בקולוסיאום ⚔</button>
          </>}
        </section>
      </div>}
      {panel && <div className="worldFloatingPanel" style={{ left: panelLeft, top: panelTop }} role="dialog" aria-modal="true">
        <section className="worldModal">
          <button className="worldModalClose" onClick={() => setPanel(null)}>✕</button>
          {panel === 'shop' && <>
            <small className="worldEyebrow">NEON MARKET / ROTATING STOCK</small>
            <h2>חנות ציוד ניאון</h2>
            <div className="worldShopMeta"><b>◈ {props.credits.toLocaleString('he-IL')} Credits</b><span>מלאי חדש בעוד {restockLabel}</span></div>
            <p className="worldPanelHint">10 פריטים בכל סבב. המלאי מתחלף לכל השחקנים כל 5 דקות. כל ציוד נותן יתרון קטן או מראה מיוחד.</p>
            <div className="worldShopGrid">
              {stock.map(item => {
                const owned = props.ownedItems.includes(item.id);
                const equipped = props.equippedItems.includes(item.id);
                return <article key={item.id} className={'worldShopItem '+item.rarity.toLowerCase()}>
                  <div className="worldItemIcon">{item.icon}</div>
                  <small>{item.rarity} · {item.slot.toUpperCase()}</small>
                  <b>{item.name}</b>
                  <p className="worldItemEffect"><strong>מה זה עושה:</strong> {item.attack > 0 ? '+' + item.attack + ' לנזק בכל פגיעה' : item.hp > 0 ? '+' + item.hp + ' נקודות חיים בתחילת הקרב' : item.description}</p>
                  {equipped ? <button disabled>מצויד ✓</button> : owned ? <button onClick={() => props.onEquip(item)}>צייד פריט</button> : <button disabled={props.credits < item.price} onClick={() => props.onBuy(item)}>קנה · ◈ {item.price}</button>}
                </article>;
              })}
            </div>
            <div className="worldInventory">
              <b>התיק שלי · {props.ownedItems.length} פריטים</b>
              {!props.ownedItems.length ? <span>עוד אין פריטים. קנה משהו מהמלאי למעלה.</span> : <div>{worldShopCatalog.filter(item => props.ownedItems.includes(item.id)).map(item => <button key={item.id} className={props.equippedItems.includes(item.id) ? 'equipped' : ''} onClick={() => props.onEquip(item)}>{item.icon} {item.name} {props.equippedItems.includes(item.id) ? '✓' : 'צייד'}</button>)}</div>}
            </div>
            <div className="worldEquipped"><b>ציוד פעיל</b><span>{props.equippedItems.length ? props.equippedItems.map(id => worldShopCatalog.find(item => item.id === id)?.name || id).join(' · ') : 'עדיין לא צויד ציוד'}</span></div>
          </>}
          {panel === 'arena' && <p>בחר את הזירה כדי להתחיל.</p>}
          {panel === 'multiplayer' && <>
            <small className="worldEyebrow">ONLINE ARENA / CROSS-DEVICE</small>
            <h2>זירת מולטיפלייר</h2>
            <p className="worldPanelHint">צור חדר ושלח את הקוד לחבר, או הצטרף לחדר קיים. הקרב ייפתח בזירה התלת־ממדית אצל שניכם.</p>
            <button className="worldMainAction" disabled={props.busy} onClick={props.onCreateRoom}>צור חדר 3D חדש</button>
            <div className="worldJoinRow"><input value={roomCode} onChange={event => setRoomCode(event.target.value.toUpperCase().slice(0,6))} placeholder="קוד חדר" maxLength={6}/><button disabled={props.busy || roomCode.trim().length < 4} onClick={() => props.onJoinRoom(roomCode.trim())}>הצטרף</button></div>
          </>}
        </section>
      </div>}
      <div className="world3dBottomHint">NEON DISTRICT · EXPLORE · EQUIP · FIGHT</div>
    </section>
  );
}
