from fastapi import APIRouter, HTTPException, Request, Response, status

from app.schemas import DetectionLine, LineCreate, LineUpdate
from app.services import LineNotFoundError, LineService


router = APIRouter(prefix="/api/lines", tags=["detection lines"])


def _service(request: Request) -> LineService:
    return request.app.state.line_service


@router.get("", response_model=list[DetectionLine])
def list_lines(request: Request):
    return _service(request).list_lines()


@router.post("", response_model=DetectionLine, status_code=status.HTTP_201_CREATED)
def create_line(line: LineCreate, request: Request):
    return _service(request).create_line(line)


@router.put("/{line_id}", response_model=DetectionLine)
def update_line(
    line_id: int,
    line: LineUpdate,
    request: Request,
):
    try:
        return _service(request).update_line(line_id, line)
    except LineNotFoundError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Detection line not found")


@router.delete("/{line_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_line(line_id: int, request: Request):
    try:
        _service(request).delete_line(line_id)
    except LineNotFoundError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Detection line not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
