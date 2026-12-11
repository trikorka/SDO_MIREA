from fastapi import FastAPI

app = FastAPI(
    title="University SDO",
    description="Система дистанционного образования университета",
    version="0.1.0"
)


@app.get("/")
def home():
    return {
        "message": "University SDO backend is running!"
    }


@app.get("/health")
def health_check():
    return {
        "status": "ok"
    }
