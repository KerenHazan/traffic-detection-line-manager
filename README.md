# Traffic Detection Line Manager

A responsive web app for drawing and managing vehicle-detection lines on a traffic-intersection image.

## Run locally (Windows PowerShell)

Python 3.10 or newer is required.

```powershell
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Open <http://127.0.0.1:8000>.

## MVP security scope

This submission is a **local, single-user MVP**, not a public multi-user service. The server only accepts loopback client addresses and the `127.0.0.1` or `localhost` Host header. Do not bind it to `0.0.0.0`, put it behind a public reverse proxy, or expose the port to the internet. The loopback check is not a substitute for authentication if the app is later deployed publicly.

The app also validates request data on the server, uses parameterized SQLite queries, rejects declared request bodies larger than 64 KiB, adds a restrictive Content Security Policy and other browser security headers, and marks API responses as non-cacheable. No credentials or deployment secrets are needed or stored in the repository. SQLite data is local and is excluded from Git.

The API has no user authentication or per-user access control. Other processes and users on the same computer can access the local service. Before any shared or internet-facing deployment, add authentication and authorization, move to a production database with protected storage, configure HTTPS and rate limits, and review the deployment configuration.

## API and storage

The REST API is served from the same origin under `/api/lines`; every API request waits five seconds by default to simulate network latency. For local development, override the delay with `TRAFFIC_API_DELAY_SECONDS`. Data is stored in `data/lines.sqlite3` and survives refreshes and server restarts.

The image is replaceable at `app/static/images/intersection.jpg`. Use a 4:3 image; line coordinates are normalized to its bounds.

## Tests

```powershell
python -m pip install -r requirements-test.txt
python -m playwright install chromium
python -m pytest -q
```

The tests cover backend CRUD, persistence, validation, the five-second delay, loopback-only access, accepted hosts, response security headers, and oversized requests. Playwright browser tests cover frontend validation, CRUD and persistence, API failure and retry behavior, and mobile layout. They start an isolated server with a temporary SQLite database and do not modify the local application data.

## Structure

- `app/api.py` — REST endpoints and HTTP error mapping.
- `app/services.py` — line-management operations.
- `app/repositories.py` — SQLite persistence.
- `app/schemas.py` — request and response validation.
- `app/static/api.js` — frontend REST client and API error handling.
- `app/static/map-view.js` — SVG drawing, endpoint rendering, and map coordinate handling.
- `app/static/line-editor.js` — editor state, draft validation, and form interactions.
- `app/static/app.js` — application state, API lifecycle, list rendering, and component orchestration.
- `app/static/` — responsive English interface and replaceable intersection image.
- `tests/` — backend API/security tests and Playwright frontend tests.

## Image credit

“Intersection 4way overview.jpg” by Jeremy Kemp, released into the public domain by its author. Source: <https://commons.wikimedia.org/wiki/File:Intersection_4way_overview.jpg>. The image is center-cropped to match the app's 4:3 map.
