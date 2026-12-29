from app.repositories import LineRepository
from app.schemas import DetectionLine, LineInput


class LineNotFoundError(Exception):
    pass


class LineService:
    def __init__(self, repository: LineRepository):
        self._repository = repository

    def list_lines(self) -> list[DetectionLine]:
        return self._repository.list_all()

    def create_line(self, line: LineInput) -> DetectionLine:
        return self._repository.create(line)

    def update_line(self, line_id: int, line: LineInput) -> DetectionLine:
        updated = self._repository.update(line_id, line)
        if updated is None:
            raise LineNotFoundError
        return updated

    def delete_line(self, line_id: int) -> None:
        if not self._repository.delete(line_id):
            raise LineNotFoundError
