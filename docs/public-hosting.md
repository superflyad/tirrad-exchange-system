# Public dashboard hosting

The repository includes two deployment paths for the full Next.js dashboard and the C++/Python API: a managed Railway project and a single-server Docker Compose stack. Both keep the API behind the dashboard's same-origin `/api/tes` route and store SQLite run history on a persistent volume. The API has no public domain or published port.

## Public demo limits

`TES_PUBLIC_MODE=1` is required in the hosted API. It permits read-only inspection, run comparison, replay verification, and one synchronous `calm_market` session at a time. A session is limited to 40 steps, 16 participants, one `DEFAULT` symbol, eight depth levels, and bounded price, cash, and volatility. Other writes, including backtests, tournaments, scheduler actions, run deletion, and queued jobs, return 403. Requests are limited to 8 KB, with a global budget of 120 per minute per API process. At 200 stored runs, new sessions return 503 until an operator archives and removes old data. The browser dashboard explains that run data is shared publicly. The local `./tes` workflow is unaffected.

This is an anonymous research demo, not a multi-user private account system. Never submit secrets or private strategy data. The browser-only [exchange lab](https://superflyad.github.io/tirrad-exchange-system/) keeps scenarios in the visitor's own browser.

## Railway Free: easiest first deployment

Railway's [December 2026 Free plan update](https://railway.com/changelog/2026-12-04-free-plan-5-dollars) provides $5 of monthly usage without a card. The Free plan permits two TES services and one 0.5 GB persistent volume. It provides an HTTPS `*.up.railway.app` domain for the dashboard. Services sleep when idle; a cold visit may take longer or require a retry while both services wake. CPU, memory, egress, and the volume draw from the allowance. If it is exhausted, the app stops until the next cycle. Check the [current Free plan details](https://docs.railway.com/pricing/free-plan) before deployment; the plan documentation can lag pricing announcements.

1. Sign in to Railway with the GitHub account that can access this repository. Create one project with two services, both sourced from `superflyad/tirrad-exchange-system`. Name them `api` and `web`.
2. Configure the `api` service with `RAILWAY_DOCKERFILE_PATH=Dockerfile.api`, `TES_PUBLIC_MODE=1`, `TES_RUN_STORE=sqlite`, and `TES_SQLITE_PATH=/data/tes_runs.sqlite`. Attach the project's single volume to `api` at `/data`. Keep Public Networking **off** for `api`. The container's entrypoint prepares the root-owned volume, then drops to the unprivileged TES user before serving requests.
3. Configure the `web` service with `RAILWAY_DOCKERFILE_PATH=Dockerfile.web`, `TES_API_ORIGIN=http://api.railway.internal:8000`, `NEXT_PUBLIC_TES_API_URL=/api/tes`, and `NEXT_PUBLIC_TES_PUBLIC_MODE=1`. Railway passes `TES_API_ORIGIN` to the Docker build. If the API service has a different name, change this URL to match its Railway private hostname. Set `PORT=3000` on `web` if Railway does not detect the exposed port.
4. Deploy the services. Generate a Railway domain for `web` only. Visit its HTTPS URL, create a demo run, open the run, and verify that it remains after redeploying `api`. Test once more after both services have slept. No custom domain or Caddy service is needed.

The Free plan's 0.5 GB RAM per service and 0.5 GB volume are small. Monitor actual memory and storage after launch. Back up the volume; a free tier is not a backup service. Railway's private network avoids publicly exposing the API, but its sleeping services may need a warm-up retry. If this proves unreliable or the monthly allowance is consumed, use the server stack below or move to a paid plan deliberately.

## Run on a server

1. Provision a Linux server with a persistent disk, Docker Engine and Compose, and a public hostname. Oracle Cloud Always Free is one possible provider, subject to account and capacity availability. Use a domain you control or an IP-derived hostname such as `A.B.C.D.sslip.io` where `A.B.C.D` is the server's public IPv4 address.
2. Permit inbound TCP 80 and 443 and UDP 443 in both the cloud network rules and host firewall. Restrict SSH to your own IP and use SSH keys. Do not expose port 3000 or 8000.
3. Clone this repository onto the server, then set `TES_DOMAIN` to that hostname. For example:

   ```bash
   git clone https://github.com/superflyad/tirrad-exchange-system.git
   cd tirrad-exchange-system
   export TES_DOMAIN=A.B.C.D.sslip.io
   docker compose up --build -d
   docker compose ps
   curl -fsS "https://$TES_DOMAIN/api/tes/health"
   ```

4. Open `https://$TES_DOMAIN`. Caddy obtains and renews the HTTPS certificate automatically once DNS and ports resolve correctly. The named `tes-data` volume keeps run history across container restarts and image rebuilds. Keep the server and Docker updated.

## Operations

Only one API worker is supported: public rate and execution limits are held in process, and SQLite is shared by that worker. Back up the database volume regularly. For a consistent backup, stop the API before copying the SQLite file, or use SQLite's online backup API. To update the deployment, pull a reviewed main commit and run `docker compose up --build -d`. Check `docker compose ps` and the HTTPS health endpoint after each update.

At the 200-run cap, stop the API, export or back up the database, then prune old runs using a reviewed maintenance workflow before restarting. Removing the Docker volume discards all run history. The Compose stack intentionally does not contain an automatic destructive retention job.

Neither deployment path contains cloud credentials. Publishing the server dashboard requires access to a hosting account. GitHub Pages continues to host the separate browser lab without a server.
