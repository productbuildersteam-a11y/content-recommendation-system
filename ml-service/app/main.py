from fastapi import FastAPI
from app.api.models import router
from app.core.config import settings

local = settings.app_env == "development"
app = FastAPI(title="Recommendation ML", openapi_url="/openapi.json" if local else None)
if local:
    app.include_router(router)


@app.get("/")
def root():
    return {"service": app.title}


@app.get("/health")
def health():
    return {"status": "ok"}
from app.api.ingestion import router as processing
app.include_router(processing)
