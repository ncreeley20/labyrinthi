# Labyrinthi

![Vite](https://img.shields.io/badge/Vite-7.x-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-18+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES2022-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![Kaplay](https://img.shields.io/badge/KAPLAY-Game%20Engine-000000?style=for-the-badge)

A browser-based maze puzzle where the player is stationary and must lure a
chasing monster onto a trap by triggering one-shot wall operations — sliding,
rotating, or swapping walls — in the correct order. Click ops out of order and
the monster catches you instead.

Built for CSCI-538: Puzzles for Computing. Shoutout Professor Butler.

## Features

- **Lure, don't run** — the player never moves. You win by reshaping the
  maze so the chasing monster walks onto the trap.
- **One-shot wall operations** — slide, rotate, or swap walls. Each op can be
  used once, and order matters: the wrong sequence gets you caught.
- **Relentless BFS monster** — the monster takes two shortest-path steps
  toward you after every wall op, so each click counts.
- **Provably unique puzzles** — a Node generator builds puzzles that have
  exactly one solution, and ships them as JSON the web client loads.

## Inspiration

This project is inspired by _The Will of the Many_ by James Islington — in
particular the kind of clever, single-attempt, heart racing maze traversal. 
One mistake and the monster has the advantage. The only way out is through memorization
of wall operations that change the state of the maze and take you one step closer to Obiteum.
Mechanics, art, and code here are original; the debt is purely thematic. If
you haven't read it, you should.

## Play it hosted

You can find the hosted website on Vercel! [Labyrinthi](https://labyrinthi.vercel.app)

## Play it Locally

```bash
cd frontend
npm install
npm run dev
```

Then open the URL Vite prints. Click a highlighted wall to trigger its op.
Press `R` to restart.

## Repository layout

- [frontend/](frontend/) — KaPlay + Vite web client. Loads pre-generated
  puzzle JSON, renders the maze, runs the monster's BFS chase, and resolves
  wall-op clicks. See [frontend/README.md](frontend/README.md).
- [generator/](generator/) — Node CLI that generates puzzles with a provably
  unique solution. Writes JSON files into `frontend/public/puzzles/`. See
  [generator/README.md](generator/README.md).
- [scripts/](scripts/) — Small utilities (e.g. XOR-encoding puzzle JSON so
  solutions aren't trivially readable from a deployed build).

## Credits

- _The Will of the Many_ by James Islington — thematic inspiration.
- Built with [KaPlay](https://kaplayjs.com/) and [Vite](https://vitejs.dev/).
