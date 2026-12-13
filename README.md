# Family Planner Kiosk

[![CI](https://github.com/zalgorithm003/family-planner/actions/workflows/ci.yml/badge.svg)](https://github.com/zalgorithm003/family-planner/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Node.js](https://img.shields.io/badge/Node.js-22-5FA04E?logo=nodedotjs&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-better--sqlite3-003B57?logo=sqlite&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A self-hosted, bilingual (Arabic / German) family planner, habit tracker and reward system for a wall-mounted touchscreen — and just as usable on phones and tablets. Everything runs on your own hardware: a small Node.js app, one SQLite file, and an optional isolated Python worker for task plugins; no cloud accounts.

## Features

**Family guide:** See [USERGUIDE.md](USERGUIDE.md) for a simple bilingual (German/Arabic) guide to daily use, rewards, custom planner blocks, settings, and Python extensions.

- **Customizable plans and Dashboard** — edit mode supports task CRUD, ordering, per-task rewards, per-profile tile visibility, and custom bilingual blocks with notes and dated checklists. The Dashboard can hide/reorder sections and stats, and shows current/next household chore rotation.
- **Coherent reward economy** — stars represent progress and achievements; coins are the spendable reward currency. Members can exchange stars for coins at an admin-configured rate, with per-person discounts for configurable streak and weekly-completion tiers. Both balances use an auditable ledger.
- **Task extensions** — admins can install Python completion plugins that return bounded bonus stars and coins. Plugins run in a separate, resource-limited container.
- **Roles** — `admin` / `manager` / `member`. Privileged operations require the admin PIN session; members can only tick off their own tasks.
- **Live sync** — WebSocket push keeps every device current; idempotent writes are queued offline and replayed on reconnect.
- **Bilingual UI with RTL** — full Arabic/German translations, 7 themes × light/dark, sleep mode, PWA install.
- **Reports** — 7-day averages, 14-day trend, leaderboard, progress calendar.
- **Integrations (optional)** — Open-Meteo weather, Donetick task import, Microsoft To Do sync, Telegram/webhook notifications.
- **Backups** — automatic daily JSON backups (30 kept), manual backup, download and one-click restore (a pre-restore snapshot is taken first). Deleted tasks/habits can be undone from the audit log.

## Architecture

```
apps/server     Fastify 5 + better-sqlite3 (TypeScript) — REST + WebSocket, serves the built web app
apps/web        React 19 + Vite + TanStack Query (TypeScript, strict) — PWA
apps/plugin-worker Python 3.12 — isolated completion-plugin runner, only used by Docker deployments
packages/shared Zod schemas, DTO types, date helpers, default content — the API contract
```

Design decisions worth knowing:

- **Completion is derived, not stored as a flag.** A task is "done" if a completion exists for the current period (day/week/month). There is no daily-reset job to fail, and streaks/history come from real data.
- **Household time zone** (default `Europe/Berlin`) defines the day boundary — not UTC.
- **Idempotent state endpoints** (`PUT /api/tasks/:id/state`, …) instead of toggles, which makes offline replay and double-taps safe.
- **Trust model:** the kiosk is a trusted-LAN device. Any client may say which family member it acts as (`x-actor-profile`); role rules (member vs. manager) apply to that claim. Everything privileged (settings, members, rewards, backups, approvals) needs the admin PIN session. Do **not** expose the port to the internet without a reverse proxy that adds authentication.
- **Plugin boundary:** only admins can install plugin source. The worker has no app database or upload mount, runs non-root with resource limits, and plugin subprocesses cannot create network sockets. Treat installed plugins as trusted code; do not install code from an untrusted source.

## Quick start

Requires Node.js 22+.

```bash
npm install
npm run dev          # API on :3000, web (hot reload) on http://localhost:5173
```

Production-style, single process:

```bash
npm run build
DATA_DIR=./data npm start     # http://localhost:3000
```

First start creates `data/planner.db` with a sample household and the admin PIN `1234`; the app forces a PIN change on first admin login. Set `ADMIN_PIN` before the first start to choose your own.

### Docker

```bash
cp .env.example .env
mkdir -p data && sudo chown 1000:1000 data     # the container runs as uid 1000
docker compose up -d --build                   # http://<host>:3000
```

### Python task plugins

The Python worker is a separate Docker Compose service. On Proxmox, you do **not** install Python or copy extension files into the container: the worker image is built from `apps/plugin-worker/` and Python source is managed in **Admin → Extensions**.

Create an extension with a synchronous `on_complete(context)` function. The context contains `profileId`, `date`, `task` (`id`, `kind`, bilingual `title`) and `baseReward` (`stars`, `coins`). Return only bonus rewards as non-negative integers: up to 1,000 bonus stars and 100,000 bonus coins per completion. For example:

```python
from datetime import date

def on_complete(context):
	task = context["task"]
	weekday = date.fromisoformat(context["date"]).weekday()  # Monday=0, Sunday=6

	if task["kind"] != "chore":
		return {"stars": 0, "coins": 0}

	return {"stars": 1 if weekday == 6 else 0, "coins": 2 if weekday >= 5 else 1}
```

The example gives chores one bonus star on Sunday and one bonus coin on weekdays or two on weekends. The task's configured rewards are awarded separately. Save the source in **Admin → Extensions**, then edit a task in **Tagesplan** and select the extension. To try it without affecting a real routine, create a test chore, assign the extension, and complete it once.

The server sends the worker a small JSON context; plugins have no database mount, run as an unprivileged user with CPU/memory/time limits, and their subprocess network syscalls are blocked. The worker is only reachable over Compose's private network and has no published host port. Treat extensions as trusted code and install only source you understand. The completion context does not include streak history.

Troubleshooting:

- `plugin_worker_unavailable`: the worker is stopped or unreachable. Check `docker compose ps` and `docker compose logs --tail=100 plugin-worker`.
- `plugin_invalid`: check that the source defines exactly `def on_complete(context):` and is valid Python. It can also mean execution failed; the response detail may say `plugin_timeout` or `plugin execution failed`.
- `plugin_invalid_result`: returned `stars` or `coins` must be non-negative integers within the limits above.
- For a timeout or execution failure, simplify the function; each execution has a short time and resource limit.

The standard `npm run dev` command starts the web app and Node server, **not** the Python worker. The worker requires Linux (`resource` limits are used) and listens on port `8000`; for local development, run it separately and set `PLUGIN_WORKER_URL` on the server to its reachable address (for example, `http://127.0.0.1:8000`). The production Proxmox setup below wires this automatically through Docker Compose.

### Import data from the old (v7–v9) version

Only relevant if you ran the earlier JSON-file version of the app. Point `--from` at a copy of the old `data/` folder.

```bash
npm run migrate:legacy -- --from /path/to/old/data --to ../../data      # relative paths resolve from apps/server
```

Imports profiles, plans, tasks (with streak history), habits, star/coin balances, redemptions, badges, history, settings and the (legacy SHA-256) PIN, which is upgraded to scrypt on first login. Use `--force` to wipe and re-import. Weekly boolean grids from the old format are anchored to the week of the last save.

## Configuration

| Variable        | Default            | Purpose                                                  |
| --------------- | ------------------ | -------------------------------------------------------- |
| `PORT` / `HOST` | `3000` / `0.0.0.0` | Listen address                                           |
| `DATA_DIR`      | `./data`           | SQLite DB, uploads, backups                              |
| `ADMIN_PIN`     | `1234`             | Initial admin PIN (first start only)                     |
| `TRUST_PROXY`   | –                  | Set `1` behind a reverse proxy so client IPs are correct |
| `LOG_LEVEL`     | `info`             | Fastify/pino log level                                   |
| `PLUGIN_WORKER_URL` | `http://127.0.0.1:8000` | Python worker URL for local development; Compose sets its private service URL automatically |

Everything else (time zone, week start, sleep mode, weather, notifications, integrations, coin exchange rate and consistency tiers) is configured in **Settings** after unlocking with the admin PIN. Secrets are stored server-side and never sent back to the browser.

## Updating an existing Proxmox installation

If Family Planner is already running from this repository in a Docker Compose checkout, update that installation in place. **Do not create a new LXC, clone into a second directory, replace `.env`, or move/delete `data/`.** The Compose project directory determines which database and uploads are mounted into the app.

1. SSH into the existing Debian LXC and enter the directory containing its current `docker-compose.yml` and `.env` (for example, `/opt/family-planner`). Confirm it is the right deployment and that you do not have local source edits to overwrite:

   ```bash
   cd /opt/family-planner
   docker compose ps
   git status --short
   git branch --show-current
   ```

   Continue only from the existing project checkout on `main`. If `git status` shows tracked changes, review and preserve them before updating; the updater intentionally refuses a dirty checkout.

2. Fast-forward the existing checkout, then run the updated updater script:

   ```bash
   git pull --ff-only origin main
   sudo scripts/update.sh --force
   ```

   This keeps the existing LXC, IP, `.env`, and `data/` volume. The updater builds the app and Python worker, stops the app to snapshot `data/` under `data/pre-update/`, then starts both services. On an app health-check failure it restores the previous app and worker images and source revision. The new app applies its additive SQLite migrations automatically at startup; do not delete or recreate the database.

3. Check both services and the existing app URL:

   ```bash
   docker compose ps
   docker compose logs --tail=100 planner plugin-worker
   curl http://127.0.0.1:3000/api/health
   docker compose exec -T planner node -e 'fetch("http://plugin-worker:8000/health").then(async r => { console.log(await r.text()); if (!r.ok) process.exitCode = 1; }).catch(e => { console.error(e); process.exit(1); })'
   ```

   No new `PLUGIN_WORKER_URL` entry is needed in the existing `.env`; Compose configures the private worker address. Reopen the same `http://<lxc-ip>:3000` address. Existing profiles, rewards, settings, and plugins remain in `data/`.

If the checkout is not on `main`, contains local changes you need to keep, or the old deployment was created from a different Compose project, stop before pulling and resolve that layout first. Do not point a second Compose project at a new empty `data/` directory and mistake it for an upgrade.

## New Proxmox installation

The planner and Python plugin worker run as separate Docker containers inside the Debian guest. Only the planner is published on port 3000; the worker is reachable only on Compose's private network.

1. Create an **unprivileged Debian 12 LXC** with nesting and keyctl enabled (`nesting=1`, `keyctl=1`). Allocate 2 CPU cores, 4 GB RAM, and at least 16 GB disk to leave room for image builds and backups. If Docker cannot start because the host/LXC lacks required kernel or cgroup features, use a Debian VM instead of making the LXC privileged.
2. In the LXC, install Docker Engine, the Compose plugin, Git, and prerequisites from Docker's Debian repository:

   ```bash
   apt-get update
   apt-get install -y ca-certificates curl git
   install -m 0755 -d /etc/apt/keyrings
   curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
   chmod a+r /etc/apt/keyrings/docker.asc
   echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian $(. /etc/os-release && printf '%s' "$VERSION_CODENAME") stable" > /etc/apt/sources.list.d/docker.list
   apt-get update
   apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
   systemctl enable --now docker
   docker compose version
   ```

3. Clone the project and set the first-start admin PIN and household timezone:

   ```bash
   git clone https://github.com/zalgorithm003/family-planner.git /opt/family-planner
   cd /opt/family-planner
   cp .env.example .env
   nano .env
   chmod 600 .env
   mkdir -p data
   chown 1000:1000 data
   ```

   Set a private `ADMIN_PIN` and the household `TZ` in `.env`. The default PIN is only for first start and the app forces you to change it at first admin login.

4. Validate Compose and build/start both services. The first build downloads the Node and Python base images and may take several minutes:

   ```bash
   docker compose config --quiet
   docker compose up -d --build
   docker compose ps
   docker compose logs --tail=100 planner plugin-worker
   ```

   Compose builds the app from the root `Dockerfile` and the worker from `apps/plugin-worker/Dockerfile`; Python and `libseccomp` are installed into the worker image. The planner uses `http://plugin-worker:8000` internally. Do not publish port 8000 or set `PLUGIN_WORKER_URL` in `.env` for this deployment.

5. Verify the app and its connection to the worker:

   ```bash
   curl http://127.0.0.1:3000/api/health
   docker compose exec -T planner node -e 'fetch("http://plugin-worker:8000/health").then(async r => { console.log(await r.text()); if (!r.ok) process.exitCode = 1; }).catch(e => { console.error(e); process.exit(1); })'
   ```

   Expect `{"status":"ok",...}` from the first command and `{"ok": true}` from the second. If either fails, check `docker compose ps` and the service logs before configuring plugins.

6. Give the LXC a reserved/static IP and open `http://<lxc-ip>:3000` on the kiosk. Sign in to Admin using the initial PIN and change it when prompted. Add code under **Admin → Extensions**, save it to validate the handler, then edit a task in **Tagesplan → Bearbeiten** and assign that extension. Test it on a new chore/task and check the resulting star/coin balance.

7. Back up and update the deployment. Plugin source is stored in the planner database under `data/`, so include the entire `data/` directory in off-device backups. To manually update both images:

   ```bash
   cd /opt/family-planner
   git pull --ff-only
   docker compose up -d --build
   docker compose ps
   ```

   Auto-update (recommended): `sudo scripts/install-updater.sh` installs a systemd timer that updates the app and Python worker from `origin/main` every 15 minutes.

### Auto-update

`scripts/update.sh` keeps the deployment on `origin/main` and rebuilds/restarts both Compose services, preserving the previous app and worker images for rollback:

- fast-forward only, and it refuses to run on a dirty checkout;
- builds the new image while the old one keeps serving, then stops the app, snapshots `data/` to `data/pre-update/` (last 7 kept), starts the new container and waits for its health check;
- on a failed build or health check it rolls back to the previous commit and image, and does not retry that commit until a newer one lands (`--force` overrides);
- `--check` reports whether an update is available (exit code 10) without changing anything;
- optional `NOTIFY_URL` (in `.env`) receives a `{"text": "..."}` webhook on success or failure.

Logs: `journalctl -u family-planner-update -f`. Manual run: `sudo systemctl start family-planner-update`.

#### Checking whether the updater works

Run these commands inside the Proxmox Debian LXC:

```bash
sudo systemctl status family-planner-update.timer
systemctl list-timers family-planner-update.timer
sudo journalctl -u family-planner-update.service -n 100 --no-pager
```

The timer should be `active (waiting)` and show a next run. The journal should end with `up to date` or `done`; look for `ERROR` if a run failed.

To check for an available release without installing it, run this from the existing project checkout:

```bash
cd /opt/family-planner
sudo scripts/update.sh --check
echo $?
```

Exit code `0` means the checkout is up to date. Exit code `10` means an update is available; `--check` does not install it. To run the updater immediately instead of waiting for the timer, use `sudo systemctl start family-planner-update.service`, then inspect its journal output above. This may install an available update and restart both containers.

## Development

```bash
npm run typecheck && npm run lint && npm test    # what CI runs
npm run format
```

Server tests use an in-memory SQLite database and an injectable clock, so day/week/time-zone behaviour is tested deterministically.

## License

[MIT](LICENSE)
