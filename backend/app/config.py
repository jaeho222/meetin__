"""설정. 값은 환경 변수에서 읽는다."""
from pydantic import model_validator
from pydantic_settings import BaseSettings

DEV_SECRET = "dev-only-secret"


class Settings(BaseSettings):
    database_url: str = "postgresql://app:devpassword@localhost:5432/app"
    secret_key: str = DEV_SECRET     # 쿠키 서명과 비밀번호 해시에 쓰는 서버만 아는 값
    cookie_secure: bool = True       # HTTPS에서만 쿠키를 보냄. 개발할 때만 끈다

    @model_validator(mode="after")
    def secret_must_be_set_in_production(self) -> "Settings":
        if self.cookie_secure and (self.secret_key == DEV_SECRET or len(self.secret_key) < 32):
            raise ValueError("배포할 때는 SECRET_KEY를 32자 이상으로 정해야 합니다 (개발 중이면 COOKIE_SECURE=false)")
        return self


settings = Settings()
