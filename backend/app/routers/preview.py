"""카카오톡 같은 곳에 모임 링크를 보냈을 때 나오는 미리보기.

미리보기를 만드는 프로그램은 화면의 스크립트를 실행하지 않아서 모임 이름을 모른다.
웹 서버(Caddy)가 그런 프로그램의 요청만 여기로 보낸다. 사람은 평소 화면을 받는다.
"""
from html import escape

from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from app.db import Pool

router = APIRouter()

PAGE = """<!doctype html>
<html lang="ko"><head><meta charset="utf-8" />
<title>{title}</title>
<meta name="robots" content="noindex" />
<meta property="og:type" content="website" />
<meta property="og:title" content="{title}" />
<meta property="og:description" content="모임 장소 정하기" />
</head><body></body></html>
"""


@router.get("/m/{slug}", response_class=HTMLResponse)
async def preview(slug: str, pool: Pool) -> str:
    title = await pool.fetchval("SELECT title FROM meeting WHERE slug = $1", slug)
    return PAGE.format(title=escape(title or "meetin__"))
