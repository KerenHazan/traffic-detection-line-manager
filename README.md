# Traffic Detection Line Manager

A small web app for drawing and managing vehicle-detection lines over a traffic-intersection photo.

## Run locally (Windows PowerShell)

Python 3.10 or newer is required.

```powershell
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload
```

Open <http://127.0.0.1:8000>. The REST API is served from the same origin under `/api/lines`; every API request waits five seconds by default. Detection lines are stored in `data/lines.sqlite3` and survive page refreshes and server restarts.

## Tests

```powershell
python -m pytest -q
```

The API delay can be changed for local development with `TRAFFIC_API_DELAY_SECONDS`. The automated suite checks CRUD, persistence, validation, missing IDs, and the five-second default delay.

## Structure

- `app/api.py` — REST endpoints and HTTP error mapping.
- `app/services.py` — line-management operations.
- `app/repositories.py` — SQLite persistence.
- `app/schemas.py` — request and response validation.
- `app/static/` — responsive frontend and replaceable intersection image.
- `tests/` — focused API tests.

The image is displayed at a 4:3 aspect ratio. To replace it, overwrite `app/static/images/intersection.jpg` with another 4:3 image; the saved line coordinates are normalized to the image bounds.

## Image credit

“Shinjuku Police Station intersection” by Yuet Man Lee (Wikimedia Commons user Yue), licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Source: <https://commons.wikimedia.org/wiki/File:Shinjuku_Police_Station_intersection.jpg>.
