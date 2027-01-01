# מכות רחוב 3D — Street Fight Israel 3D

The new 3D version of Street Fight Israel. The game now starts in a **3D lobby** you walk around in.

## What's in the lobby

| Glowing circle | What it does |
|---|---|
| 🔴 **זירת הקרב** (Fight arena) | Fight a bot in the 3D colosseum. Pick the opponent and difficulty. |
| 🔵 **קרב עם חבר** (Fight a friend) | Make a room and send the code to a friend, or join with a code. |
| 🟡 **חדר הלבשה** (Changing room) | Opens the **old game screen**, kept only as a placeholder for changing your fighter. |
| 🟣 **מסוף קודים** (Code terminal) | Type a secret code to unlock a secret fighter. |

Controls: **W A S D** or the joystick to walk, **E** to use a station.
In a fight: **J** punch, **K** kick, **L** guard, **Space** jump, **U** ultimate.

## What was kept from the original game (`donuts570/street_fighting_game`)

- **The whole server, unchanged:** `worker.ts`, `backend/`, `functions/`, `wrangler.jsonc` (Cloudflare Worker + Supabase, rooms, bots, friends, profiles, admin, maintenance mode).
- **All fighter pictures and sounds:** `public/resources/`.
- **All 30 fighters and their stats:** `src/data/fighters.ts`.
- **All unlock codes:** `src/data/unlocks.ts` (same browser storage, so old unlocks still work).
- **The 3D colosseum arena:** `src/arena3d.ts`.
- **The old game screen:** `src/legacy/` — only used for the changing room.

Still loaded from the old AppDeploy server (not in the original repo): the Elad and Eitan pictures and sounds, the 3D shop/colosseum model files, and the story pictures. If that server goes down, they need to be uploaded into `public/resources/`.

## New files

- `src/App.tsx` — the lobby screen, and switching between lobby, fight and changing room.
- `src/game/lobbyScene.ts` — the 3D lobby world.
- `src/game/Fight3D.tsx` — the 3D fight screen.
- `src/game/server.ts` — talks to the server.
- `src/game/Joystick.tsx` — on-screen joystick for phones.
- `plans/street-fight-3d.md` — the build plan with the next steps.

## Run it

```
npm install
npm run dev
```

Deploying works the same as before (`npm run deploy`, with the `SUPABASE_SERVICE_ROLE_KEY` secret set).

