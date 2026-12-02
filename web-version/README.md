# Fish Counter - web version

A 3D underwater adventure built with HTML, CSS, JavaScript and Three.js, with a Node.js server.
The Fish Game API (https://marcconrad.com/uob/fish/doc.php) provides the checkpoint puzzles.

## Run it
1. Install Node.js (LTS) from https://nodejs.org
2. In this folder run: `npm install`
3. Start the server: `npm start`
4. Open http://localhost:3000 in Chrome (do not open index.html directly)
5. Create an account, log in, press Play and choose a level.

## Controls
- W/S or Up/Down arrows: swim forward/back
- A/D or Left/Right arrows: turn
- Space: up. Shift: down
- E at a gate: open the fish-counting puzzle. Click or press 0-9 to answer. Esc closes it.
- Esc while swimming: pause menu (resume, restart level, main menu, log out). Leaving the browser tab also pauses.

## Tests
Run `npm test` (Node 20 or newer). It starts the server with a fake Fish API and checks accounts, sessions,
passwords, puzzles, scores, level unlocking, that every level can be finished, and the mines and predators.

## Levels
| Level | Name | Gates | Mines | Predators |
|-------|------|-------|-------|-----------|
| 1 | The Shallows | 2 | 13 | 3 |
| 2 | Kelp Maze | 3 | 18 | 4 (faster) |
| 3 | Shark Alley | 4 (narrower) | 24 | 5 (fastest) |

Finish a level to unlock the next one. The level data is in `public/js/levels.js`.

## How to play
Swim from the start through the glowing gates to the treasure chest. Rock walls and closed gates
block the way. To open a gate, count the fish in a picture (ignore the treasure chests).

## Dangers
- Sea mines float in every area. Touching one makes it explode.
- Predator fish patrol behind the walls. They chase you when you come close; they are slower than you
  and cannot swim through rocks or closed gates.
- You have 3 lives per attempt. After a hit you are protected for 2 seconds (the fish blinks).

## Scores
Each level has its own score: 1000 points, minus 3 for every second slower than the level's par time,
minus 50 for every wrong puzzle answer. Every player keeps their best score per level. There is a
high score table for each level and an Overall table (the sum of the best scores).

## Architecture
Browser -> our Node server -> Fish Game API.
- Accounts: passwords are saved only as salted scrypt hashes (`services/users.js`).
- Login: the server sends a random session token in an HttpOnly cookie and keeps only its hash
  (`services/sessions.js`). "Remember me" makes the cookie last 7 days.
- Puzzles: the server asks the Fish API for a picture and keeps the answer itself. The browser only
  receives the picture and a random puzzle id (`services/fishApi.js`, `services/puzzleStore.js`).
- Scores and progress: calculated and checked on the server (`services/scores.js`,
  `services/levelRules.js`). A score is only accepted after the level's puzzles were solved, and a level
  can only be scored once the one before it has been finished.
- Data files are written to `data/` (not uploaded to GitHub).

## Status
- Day 1: 3D underwater scene and swimmable fish.
- Day 2: reef level with rock collisions, two gates, a treasure chest and a timer.
- Day 3: Fish API puzzles at the gates (through our own server).
- Day 4: accounts, hashed passwords, login with remember-me cookie, menus, saved high scores.
- Day 5: sea mines, predator fish that chase the player, lives and a game over box.
- Day 6: three levels, level select with unlocking, per-level and overall high scores.
