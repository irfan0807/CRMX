from pydantic_settings import BaseSettings
from functools import lru_cache
from typing import List


class Settings(BaseSettings):
    # Service
    service_name: str = "crmx-ai-service"
    app_version: str = "1.0.0"
    environment: str = "development"
    host: str = "0.0.0.0"
    port: int = 8000
    debug: bool = False
    log_level: str = "INFO"
    
    # Database (MongoDB)
    mongodb_uri: str
    
    # Redis
    redis_url: str = "redis://localhost:6379/0"
    
    # CORS
    cors_origins: str = "http://localhost:3000,http://localhost:3001"
    
    # LLM - OpenAI
    openai_api_key: str = ""
    
    # LLM - Anthropic
    anthropic_api_key: str = ""
    
    # LLM Configuration
    default_model: str = "gpt-4-turbo-preview"
    openai_model: str = "gpt-4-turbo-preview"
    anthropic_model: str = "claude-3-5-sonnet-latest"
    max_tokens: int = 4096
    temperature: float = 0.7
    
    # Shared key the CRMX API sends in X-Internal-Key. Required in production.
    internal_api_key: str = ""

    # Rate Limiting
    rate_limit_requests: int = 100
    rate_limit_window: int = 60
    
    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.cors_origins.split(",")]
    
    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"


@lru_cache()
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
