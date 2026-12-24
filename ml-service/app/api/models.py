from fastapi import APIRouter

router = APIRouter(prefix="/api/v1/models")


@router.get("/status")
def status():
    return {"trained": False, "loaded": False, "models": []}