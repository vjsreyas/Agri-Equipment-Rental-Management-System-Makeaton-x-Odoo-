from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.common import ErrorOut
from app.core.enums import ErrorCode

STATUS = {
    ErrorCode.VALIDATION_FAILED: 422, ErrorCode.UNAUTHORIZED: 401, ErrorCode.FORBIDDEN: 403,
    ErrorCode.NOT_FOUND: 404, ErrorCode.SLOT_CONFLICT: 409, ErrorCode.INVALID_TRANSITION: 409,
    ErrorCode.REASON_REQUIRED: 422, ErrorCode.CONFLICT: 409, ErrorCode.ALREADY_BOOKED: 409,
    ErrorCode.IDEMPOTENCY_CONFLICT: 409, ErrorCode.IDEMPOTENCY_IN_PROGRESS: 409, ErrorCode.RATE_LIMITED: 429,
    ErrorCode.INVALID_SIGNATURE: 401, ErrorCode.FEATURE_DISABLED: 501, ErrorCode.UNKNOWN_UNIT: 422,
    ErrorCode.NO_TARIFF: 422, ErrorCode.INTERNAL: 500,
}


class AppError(Exception):
    def __init__(self, code: ErrorCode, message: str, details: dict | None = None, status: int | None = None):
        self.code, self.message, self.details = code, message, details
        self.status = status or STATUS[code]


def not_found(what: str) -> AppError:
    return AppError(ErrorCode.NOT_FOUND, f"{what} not found. Check the id or refresh the list.")


def body(code: ErrorCode, message: str, details: dict | None = None) -> dict:
    return ErrorOut.model_validate({"code": code, "message": message, "details": details}).model_dump(mode="json")


def install(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app(_: Request, e: AppError):
        return JSONResponse(body(e.code, e.message, e.details), status_code=e.status)

    @app.exception_handler(RequestValidationError)
    async def _val(_: Request, e: RequestValidationError):
        fields = [{"field": ".".join(str(p) for p in err["loc"]), "message": err["msg"]} for err in e.errors()]
        return JSONResponse(body(ErrorCode.VALIDATION_FAILED, "Some inputs are invalid. Fix the listed fields and retry.",
                                 {"fields": fields}), status_code=422)

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, e: StarletteHTTPException):
        code = {401: ErrorCode.UNAUTHORIZED, 403: ErrorCode.FORBIDDEN, 404: ErrorCode.NOT_FOUND,
                405: ErrorCode.NOT_FOUND, 429: ErrorCode.RATE_LIMITED}.get(e.status_code, ErrorCode.INTERNAL)
        return JSONResponse(body(code, str(e.detail)), status_code=e.status_code)

    @app.exception_handler(Exception)
    async def _any(_: Request, e: Exception):
        import logging
        logging.getLogger("app").exception("unhandled error")
        return JSONResponse(body(ErrorCode.INTERNAL, "Something went wrong on our side. Retry; if it persists, tell the owner."),
                            status_code=500)


ERROR_RESPONSES = {s: {"model": ErrorOut, "description": d} for s, d in
                   [(401, "Missing/invalid token"), (403, "Role not allowed"), (404, "Not found"),
                    (409, "Conflict (SLOT_CONFLICT, INVALID_TRANSITION, ...)"), (422, "Validation failed")]}
