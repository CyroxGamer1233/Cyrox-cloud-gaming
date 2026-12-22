# Cyrox Cloud Gaming

Cyrox Cloud Gaming is a browser dashboard and a small control plane for assigning a compatible remote desktop/game host to a player session.

## Included

- Responsive game-library dashboard with search and genre filters.
- Express control-plane API and health checks.
- Authenticated GPU-host registration, heartbeat, and offline status.
- Session assignment with one active player per Selkies host.
- Browser link to the host's secured Selkies desktop.
- Host-agent process with endpoint health checks and re-registration after control-plane restarts.
- Selkies + Caddy HTTPS deployment files, Docker image, automated API tests, and GitHub Actions CI.

## Run the control plane

Requirements: Node.js 20 or newer.

\`\`\`bash
npm install
cp .env.example .env
\`\`\`

Generate a private host token and put it in HOST_REGISTRATION_TOKEN inside .env:

\`\`\`bash
openssl rand -hex 32
\`\`\`

Start the control plane:

\`\`\`bash
npm run dev
\`\`\`

Open http://localhost:3000. In GitHub Codespaces, open forwarded port 3000.

Run tests with:

\`\`\`bash
npm test
\`\`\`

## Run a browser streaming host

The streaming host is a separate Linux machine. It needs a compatible GPU, a public DNS name, and ports 80/443 reachable from the internet. Selkies provides the browser desktop and streaming layer; Cyrox assigns its secured desktop URL to a session.

1. Point a DNS record such as play.example.com to the GPU host's IP address.
2. On the GPU host, copy deploy/selkies/.env.example to .env and set the domain and a strong unique Selkies password.
3. Install Docker, Docker Compose, and the GPU vendor's container runtime/driver support.
4. Choose the GPU overlay and start the stack from deploy/selkies.

For NVIDIA:

\`\`\`bash
docker compose -f docker-compose.yml -f docker-compose.nvidia.yml up -d
\`\`\`

For Intel or AMD, first get the render-node group ID and then start:

\`\`\`bash
export RENDER_GID=$(stat -c %g /dev/dri/renderD128)
docker compose -f docker-compose.yml -f docker-compose.intel-amd.yml up -d
\`\`\`

The included Caddy proxy obtains HTTPS certificates for the configured public domain and forwards traffic to Selkies. Do not expose Selkies' internal port 8080 directly to the public internet. For a software-rendered test host only, the base compose file can run without a GPU overlay.


Minecraft in this catalog means Java Edition on a compatible Linux host. Bedrock Edition is not configured by this Linux desktop template.

The Selkies desktop image provides a remote desktop environment, not paid PC game licences. Install only games you are authorised to use on the host/desktop. This setup does not automatically install or launch proprietary games.

Selkies defaults to browser WebSocket transport. Its WebRTC transport is optional and needs appropriate firewall/STUN/TURN networking for the chosen deployment. See the official [Getting Started](https://docs.selkies.io/latest/start/) and [WebRTC firewall guide](https://docs.selkies.io/latest/firewall/) before changing transport settings.

## Connect the host to the control plane

On the control-plane server, set HOST_REGISTRATION_TOKEN to a long random secret and restart the app.

On the GPU host, run the host agent from a checkout of this repository (or copy host-agent/agent.js and use Node.js). Set:

\`\`\`bash
export CONTROL_PLANE_URL=https://your-control-plane.example.com
export HOST_REGISTRATION_TOKEN='same-secret-as-control-plane'
export HOST_ID=cyrox-gpu-01
export HOST_NAME='Cyrox GPU Host'
export HOST_STREAM_URL=https://play.example.com
export HOST_GAMES=minecraft,supertuxkart,openttd,0ad
npm run host:agent
\`\`\`

The agent checks that the Selkies URL responds, registers the host, and sends a heartbeat every 15 seconds. It automatically tries to re-register if the control plane restarts. Hosts go offline after 45 seconds without a heartbeat. On clean shutdown the agent marks the host offline.

An example systemd unit is in deploy/host-agent/cyrox-host-agent.service.example. Edit its user and installation paths before enabling it. Store host tokens in the referenced environment file, not in Git.

The host agent does not install games, control a game launcher, or create isolated desktops. It advertises the secured Selkies desktop endpoint. A player opens that desktop and starts a game already installed and licensed on the host.

## Control-plane API

- GET /api/health — application status and online host count.
- GET /api/games — game catalog.
- GET /api/hosts — public host availability (no registration secret or stream URL).
- POST /api/hosts/register — authenticated host registration.
- POST /api/hosts/:hostId/heartbeat — authenticated heartbeat.
- POST /api/hosts/:hostId/offline — authenticated offline status.
- POST /api/session — assign a game to an available compatible host.
- POST /api/session/:sessionId/close — close a session.

Host endpoints require Authorization: Bearer <HOST_REGISTRATION_TOKEN>. Public stream URLs must use HTTPS; HTTP is accepted only for localhost development.

## Deploy the control plane with Docker

\`\`\`bash
docker build -t cyrox-cloud-gaming .
docker run --restart unless-stopped -p 3000:3000 \\
  -e HOST_REGISTRATION_TOKEN='your-long-random-secret' \\
  cyrox-cloud-gaming
\`\`\`

Set PORT if your hosting platform assigns a different port.

## Current limits

- One Selkies desktop host supports one active Cyrox session at a time. Run separate isolated host instances to serve separate players.
- Sessions and host registrations are stored in process memory; a control-plane restart clears them. The agent re-registers, but existing sessions are lost. Use a persistent database before public multi-user production.
- The app assigns a desktop endpoint; it does not automatically launch the selected game.
- Frame rate, resolution, latency, and controller support depend on the GPU, encoder, network, client device, and Selkies configuration. The UI does not promise 1080p.
- Do not treat this starter as a public multi-user service until user authentication, persistent storage, per-user isolated desktops, abuse controls, and operational monitoring are added.

## Scripts

- npm run dev — development server.
- npm start — production server.
- npm test — API integration tests.
- npm run host:agent — run the host heartbeat agent.

## Run games inside GitHub Codespaces

The Codespaces mode runs a Selkies Linux desktop in Docker and installs these free games in that desktop image: SuperTuxKart, OpenTTD, and 0 A.D. Minecraft is listed as a manual setup because it requires the user's own legitimate account/launcher; this project does not bundle Minecraft.

1. Rebuild the Codespace after the Docker feature is added (Codespaces: **Full Rebuild**).
2. Create a root `.env` file and set a strong desktop password:
   ```bash
   cp .env.example .env
   echo "SELKIES_BASIC_AUTH_USER=cyrox" >> .env
   echo "SELKIES_BASIC_AUTH_PASSWORD=$(openssl rand -hex 24)" >> .env
   ```
3. Build and start the Linux gaming desktop:
   ```bash
   docker compose -f deploy/codespaces/docker-compose.yml build
   docker compose -f deploy/codespaces/docker-compose.yml up -d
   docker compose -f deploy/codespaces/docker-compose.yml ps
   ```
4. Keep the Node control plane running with `npm run dev`. Open forwarded port **8080** privately to access Selkies; port **3000** is the Cyrox dashboard.
5. Select a locally installed game in the dashboard. The backend launches only fixed, allowlisted game commands inside the named gaming container.

Useful commands:
- Logs: `docker compose -f deploy/codespaces/docker-compose.yml logs -f`
- Stop desktop: `docker compose -f deploy/codespaces/docker-compose.yml down`
- Rebuild after changing installed games: `docker compose -f deploy/codespaces/docker-compose.yml build --no-cache && docker compose -f deploy/codespaces/docker-compose.yml up -d`

**Codespaces limitations:** GitHub Codespaces is a development environment, not a dedicated GPU cloud-gaming server. This setup uses whatever CPU/software rendering the Codespace exposes; performance, audio, gamepad input, and WebRTC connectivity depend on Codespaces networking and browser support. UDP/WebRTC forwarding may be restricted, and 1080p/60 FPS or commercial-game compatibility is not guaranteed. The Codespace may stop when idle and its storage/compute quotas apply. Do not expose the stream port publicly; keep it private and use a strong password. For serious low-latency gaming, a GPU host is required.
