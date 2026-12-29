import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

from app.schemas import DetectionLine, LineInput


class LineRepository:
    def __init__(self, database_path: Path):
        self._database_path = database_path
        self._database_path.parent.mkdir(parents=True, exist_ok=True)
        self._initialize()

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        connection = sqlite3.connect(self._database_path, timeout=10)
        connection.row_factory = sqlite3.Row
        try:
            yield connection
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()

    def _initialize(self):
        with self._connect() as connection:
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS detection_lines (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    direction TEXT NOT NULL CHECK (direction IN ('forward', 'backward', 'both')),
                    start_x REAL NOT NULL,
                    start_y REAL NOT NULL,
                    end_x REAL NOT NULL,
                    end_y REAL NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )

    @staticmethod
    def _to_model(row: sqlite3.Row) -> DetectionLine:
        return DetectionLine(
            id=row["id"],
            name=row["name"],
            direction=row["direction"],
            start={"x": row["start_x"], "y": row["start_y"]},
            end={"x": row["end_x"], "y": row["end_y"]},
            created_at=row["created_at"],
        )

    def list_all(self) -> list[DetectionLine]:
        with self._connect() as connection:
            rows = connection.execute(
                "SELECT * FROM detection_lines ORDER BY id"
            ).fetchall()
        return [self._to_model(row) for row in rows]

    def get(self, line_id: int) -> DetectionLine | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM detection_lines WHERE id = ?", (line_id,)
            ).fetchone()
        return self._to_model(row) if row else None

    def create(self, line: LineInput) -> DetectionLine:
        with self._connect() as connection:
            cursor = connection.execute(
                """
                INSERT INTO detection_lines
                    (name, direction, start_x, start_y, end_x, end_y, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                self._values(line),
            )
            row = connection.execute(
                "SELECT * FROM detection_lines WHERE id = ?", (cursor.lastrowid,)
            ).fetchone()
        return self._to_model(row)

    def update(self, line_id: int, line: LineInput) -> DetectionLine | None:
        with self._connect() as connection:
            cursor = connection.execute(
                """
                UPDATE detection_lines
                SET name = ?, direction = ?, start_x = ?, start_y = ?,
                    end_x = ?, end_y = ?
                WHERE id = ?
                """,
                (*self._values(line)[:-1], line_id),
            )
            if cursor.rowcount == 0:
                return None
            row = connection.execute(
                "SELECT * FROM detection_lines WHERE id = ?", (line_id,)
            ).fetchone()
        return self._to_model(row)

    def delete(self, line_id: int) -> bool:
        with self._connect() as connection:
            cursor = connection.execute(
                "DELETE FROM detection_lines WHERE id = ?", (line_id,)
            )
        return cursor.rowcount > 0

    @staticmethod
    def _values(line: LineInput) -> tuple:
        return (
            line.name,
            line.direction,
            line.start.x,
            line.start.y,
            line.end.x,
            line.end.y,
            datetime.now(timezone.utc).isoformat(),
        )
