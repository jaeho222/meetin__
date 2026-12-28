"""오류 응답을 {"code", "message"} 한 가지 모양으로 맞춘다. 화면은 code로 구분한다."""
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, **extra: object) -> None:
        self.status = status
        self.body = {"code": code, "message": message, **extra}


def add_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def api_error(_: Request, e: ApiError) -> JSONResponse:
        return JSONResponse(e.body, e.status)

    @app.exception_handler(RequestValidationError)
    async def invalid_input(_: Request, e: RequestValidationError) -> JSONResponse:
        # 입력값(비밀번호 등)은 응답에 담지 않고, 어느 칸이 틀렸는지만 알려준다
        fields = sorted({str(x["loc"][-1]) for x in e.errors()})
        return JSONResponse({"code": "invalid_input", "message": "입력 형식이 틀림", "fields": fields}, 422)
