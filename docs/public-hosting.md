# Public dashboard hosting

The repository includes a single-server Docker Compose deployment for the full Next.js dashboard and the C++/Python API. It uses Caddy for HTTPS and a Docker volume for SQLite run history. The API has no published port; visitors reach it through the dashboard's same-origin `/api/tes` route.

## Public demo limits

`TES_PUBLIC_MODE=1` is required in the hosted API. It permits read-only inspection, run comparison, replay verification, and one synchronous `calm_market` session at a time. A session is limited to 40 steps, 16 participants, one `DEFAULT` symbol, eight depth levels, and bounded price, cash, and volatility. Other writes, including backtests, tournaments, scheduler actions, run deletion, and queued jobs, return 403. Requests are limited to 8 KB, with a global budget of 120 per minute per API process. At 200 stored runs, new sessions return 503 until an operator archives and removes old data. The browser dashboard explains that run data is shared publicly. The local `./tes` workflow is unaffected.

This is an anonymous research demo, not a multi-user private account system. Never submit secrets or private strategy data. The browser-only [exchange lab](https://superflyad.github.io/tirrad-exchange-system/) keeps scenarios in the visitor's own browser.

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

The included Compose stack has no cloud account or server credentials. Deployment requires access to the chosen host and the server hostname. GitHub Pages continues to host the separate browser lab without a server.
