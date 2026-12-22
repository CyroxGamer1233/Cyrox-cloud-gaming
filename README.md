# Cyrox Cloud Gaming

A responsive browser dashboard and cloud-gaming control-plane prototype.

## Current capabilities

- Responsive game discovery UI with search and genre filters.
- Express API for health checks, game catalog, and demo session creation.
- WebSocket room relay at `/signal` for exchanging WebRTC signalling messages.
- Fullscreen player placeholder.
- Automated API smoke tests and GitHub Actions CI.

## Run locally or in GitHub Codespaces

Requirements: Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open **Ports → 3000** in Codespaces, or visit `http://localhost:3000` locally.

Run the automated tests:

```bash
npm test
```

For production mode:

```bash
npm start
```

## API

- `GET /api/health` — service status and whether a streaming host is connected.
- `GET /api/games` — available game catalog.
- `POST /api/session` — create a waiting demo session. JSON body: `{"gameId":"minecraft"}`.

The session endpoint does **not** launch a game. Sessions are currently held in server memory and are lost when the process restarts.

## What is still required for real cloud gameplay

This repository does not include a game-running GPU machine or a video encoder. Codespaces is suitable for developing and hosting this dashboard, not for providing a dedicated gaming GPU.

To stream real gameplay, deploy a separate authorised host machine with:
1. A supported GPU and the games installed with valid licences.
2. A game capture/encoder and a low-latency streaming service.
3. A secure host-to-control-plane connection and session allocation.
4. WebRTC media transport with correctly configured STUN/TURN where needed.
5. Authentication, host isolation, session cleanup, and rate limiting.

The current WebSocket endpoint is only a basic signalling relay; it is not a complete or production-secure streaming stack. The displayed 1080p figure is a target, not a guarantee.

## Deployment note

Deploy the web service on a Node.js host that supports long-lived WebSocket connections. Configure the service to run `npm start` and expose its assigned `PORT`. A separate GPU host is still required for actual gameplay.
