"""비밀번호 해시와 서명 쿠키."""
import asyncio
import hashlib
import hmac

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Request, Response
from itsdangerous import BadSignature, URLSafeSerializer
from starlette.concurrency import run_in_threadpool

from app.config import settings

_hasher = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1)
_slots = asyncio.Semaphore(4)      # 해시 하나에 메모리 19MB. 몰려도 동시에 4개까지만 계산한다
COOKIE_MAX_AGE = 60 * 60 * 24 * 400      # 브라우저가 허용하는 최대 기간


def _peppered(password: str) -> str:
    """4자리는 1만 가지뿐이라, 서버만 아는 값을 섞어 DB만 유출됐을 때 바로 풀리지 않게 한다."""
    return hmac.new(settings.secret_key.encode(), b"password:" + password.encode(), hashlib.sha256).hexdigest()


async def hash_password(password: str) -> str:
    # 해시는 일부러 느린 계산이라, 다른 요청이 멈추지 않도록 별도 스레드에서 한다
    async with _slots:
        return await run_in_threadpool(_hasher.hash, _peppered(password))


async def verify_password(password_hash: str, password: str) -> bool:
    def check() -> bool:
        try:
            return _hasher.verify(password_hash, _peppered(password))
        except VerifyMismatchError:
            return False

    async with _slots:
        return await run_in_threadpool(check)


def _signer(kind: str) -> URLSafeSerializer:
    return URLSafeSerializer(settings.secret_key, salt=f"cookie:{kind}")


def set_cookie(response: Response, kind: str, slug: str, value: int) -> None:
    """kind: me(참여자 번호) 또는 host(모임을 만든 브라우저 표시). 모임마다 따로 저장된다."""
    response.set_cookie(
        f"{kind}_{slug}", _signer(kind).dumps([slug, value]), max_age=COOKIE_MAX_AGE,
        path=f"/api/meetings/{slug}", httponly=True, secure=settings.cookie_secure, samesite="lax",
    )


def read_cookie(request: Request, kind: str, slug: str) -> int | None:
    """서명이 틀리거나 다른 모임의 쿠키면 None."""
    try:
        cookie_slug, value = _signer(kind).loads(request.cookies.get(f"{kind}_{slug}", ""))
    except (BadSignature, ValueError, TypeError):
        return None
    return value if cookie_slug == slug else None
