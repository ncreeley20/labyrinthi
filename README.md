# Puzzle Hunt

A browser-based maze puzzle where the player is stationary and must lure a
chasing monster onto a trap by triggering one-shot wall operations — sliding,
rotating, or swapping walls — in the correct order. Click ops out of order and
the monster catches you instead.

## Inspiration

This project is inspired by _The Will of the Many_ by James Islington — in
particular the kind of clever, single-attempt spatial trials its characters
have to reason through. The trap-the-pursuer mechanic and the "one shot, get
the order right" feel of the wall ops are a small homage to that book.
Mechanics, art, and code here are original; the debt is purely thematic. If
you haven't read it, you should.

## Play it hosted

You can find the hosted website on vercel! [Labryrinthi](labyrinthi.vercel.app)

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
