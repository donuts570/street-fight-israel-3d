# Blueprint: Street Fight Israel → full 3D game

**Objective:** New repo where the whole game is 3D and starts in a 3D lobby. Keep the server, all fighter pictures/sounds, all unlock codes. The old 2D screen stays only as a placeholder for changing characters.

**Mode:** direct (single owner, no CI). Each step = one commit, built and checked in the browser before the next.

**Invariants (must stay true after every step):**
- `npx vite build` succeeds.
- `backend/`, `worker.ts`, `functions/`, `wrangler.jsonc` are not changed (the live server keeps working).
- All 11 codes in `src/data/unlocks.ts` still unlock the same fighter as in the original game.
- Browser storage keys stay the same (`street-fight-*`), so players keep their unlocks/XP.

---

## Step 1 — New repo skeleton + 3D lobby ✅ DONE
- Copied the server, `public/resources/`, configs, colosseum arena.
- Pulled the fighter list into `src/data/fighters.ts` and the codes into `src/data/unlocks.ts`.
- New 3D lobby (`src/game/lobbyScene.ts`): walkable plaza, 4 stations, statues of unlocked fighters.
- New 3D fight screen (`src/game/Fight3D.tsx`) on the existing server API (bot, boss robot, friend rooms).
- Old game moved to `src/legacy/` and opened only from the changing room.
- **Check:** start the game → 3D lobby appears → walk to each circle → E works; bot fight starts and ends; code terminal unlocks a fighter.

## Step 2 — 3D character changing room (replaces the placeholder)
- **Context:** `src/legacy/LegacyCharacterMenu.tsx` is the old screen; `src/data/unlocks.ts` has `isUnlocked`, `setPick`.
- **Tasks:** a 3D room with fighters on stands; walk up to one and press E to pick it; locked ones are dark with a 🔒; show stats and upgrades (HP/damage with XP, same `street-fight-upgrades` storage).
- **Check:** picking a fighter here changes the fighter in the lobby and in fights.
- **Exit:** the yellow station no longer opens the old screen.

## Step 3 — Real 3D fighter bodies in the arena
- **Context:** `src/arena3d.ts` draws fighters as flat photo cards.
- **Tasks:** use the lobby fighter model (`makeFighterModel`) in the arena with punch/kick/guard/jump animations; keep photo faces.
- **Check:** each action has a visible animation; 60 fps on the user's PC.

## Step 4 — 3D ultimates
- **Tasks:** one 3D effect per ultimate type (`lemon`, `nuke`, `kamehameha`, `rocket`, `rebeccaGas`, `kim` tank, ...); reuse the projectile pictures in `public/resources/`.
- **Check:** every fighter's ultimate shows its effect and plays its sound.

## Step 5 — Move the rest of the old features into 3D
- Story mode (`/api/rooms/story`), quests, battle pass, victory chest, shop (`src/world3d-data.ts`), profile save/load, invites. One station or room each.
- **Exit:** `src/legacy/` can be deleted.

## Step 6 — Save the remote assets
- Download `elad-air.png`, `eitan-kufri-ofri.png`, their ultimate sounds, `models/shop.fbx`, `models/colosseum.3mf`, `story/*` from the old AppDeploy host into `public/resources/` and update the links in `src/data/fighters.ts`, `src/game/Fight3D.tsx`, `worker.ts`.

**Parallel:** steps 2, 3 and 6 don't touch the same files and can be done in any order. Step 4 needs step 3. Step 5 goes last.

**Rollback:** every step is one commit; `git revert <commit>` undoes it.
