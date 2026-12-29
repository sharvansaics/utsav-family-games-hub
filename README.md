# Utsav Hub — Family Games Arena

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/sharvansaics/utsav-family-games-hub)

A zero-lag, real-time multiplayer family games website built for **30–40+ players** in one room, featuring two polished games:

1. **Housie Royale (90-Ball Tambola)**
   - Server-authoritative valid 3×9 ticket generator (1, 2, or 3 tickets per player)
   - 3D tumbling caller orb, 1–90 master board, nickname history ribbon, optional voice announcements, and manual/auto-call modes
   - Auto-verified claims & instant points for **Early Five, Top Line, Middle Line, Bottom Line, Diagonal, Four Corners, Full House, and 2nd Full House**
   - Sparkle pop/daub effects, optional Auto-Pop helper, 4 ticket themes, pattern highlighter (`★`), live `"1 LEFT!"` proximity alerts, printable tickets, Winner Spotlight overlay, and live leaderboard

2. **Trivia Royale (Family Quiz Show)**
   - **108 curated family-friendly questions** across 6 categories
   - Synced server countdown timer with SVG ring, **50/50 lifeline**, speed bonus, streak multipliers (up to 2×), live vote bar charts, answer race bar, and championship top-3 podium

## Room Creation Rules, QR & Host Tools
- Scannable offline-safe **QR code** (`/api/qr/:code`) in Lobby and header modal
- Player limit per room: configurable from **2 to 60** (default **40**)
- Optional **room passcode**, **Late Join** toggle, **Room Lock**, **Kick Player**, and **Host Shoutout Banner**
- **Big TV / Projector Mode** (`📺`), live latency indicator (`🟢 --ms`), PWA installable (`Add to Home Screen`), and downloadable golden scoreboard `.png`

## Quick Start

```bash
npm install
npm start
```

Open `http://localhost:3000` (or the Wi-Fi LAN URL printed in the terminal).

## Run Tests

```bash
npm test
```

## Deploy to the Internet (Free, Supports WebSockets)
> Note: Netlify only supports static sites/serverless functions, which cannot hold persistent Socket.IO rooms. Use **Render**, **Railway**, or **Fly.io** instead.

- **One-click Render deploy:** Click the **Deploy to Render** button at the top of this README (uses `render.yaml`).
- **Docker / Railway / Fly.io:** Uses the included `Dockerfile` directly.
