"""설정. 값은 환경 변수에서 읽는다."""
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "postgresql://app:devpassword@localhost:5432/app"


settings = Settings()
