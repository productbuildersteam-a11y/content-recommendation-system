from pathlib import Path
from typing import Literal
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env")
    app_env: Literal["development", "test", "production"]
    host: str = Field(min_length=1)
    port: int = Field(ge=1, le=65535)
    model_dir: Path
    dataset_dir: Path


settings = Settings()