import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent.parent


def _database_url() -> str:
    """La base SQLite siempre se ubica junto al proyecto, sin importar desde qué carpeta se lance uvicorn.

    Con una ruta relativa (sqlite:///./moto_altiplano.db) cada carpeta de arranque creaba una base nueva
    y vacía, y parecía que los datos editados "no se guardaban".
    """
    url = os.getenv("DATABASE_URL")
    if not url:
        return f"sqlite:///{(BASE_DIR / 'moto_altiplano.db').as_posix()}"
    if url.startswith("sqlite:///") and ":memory:" not in url:
        ruta = Path(url[len("sqlite:///"):])
        if not ruta.is_absolute():
            return f"sqlite:///{(BASE_DIR / ruta).resolve().as_posix()}"
    return url


SECRET_KEY = os.getenv("SECRET_KEY", "dev-cambia-esto-en-produccion")
DATABASE_URL = _database_url()
TOKEN_MINUTES = int(os.getenv("TOKEN_MINUTES", "480"))

if SECRET_KEY == "dev-cambia-esto-en-produccion" and os.getenv("ENVIRONMENT") == "production":
    raise ValueError("¡Peligro! Debes configurar una SECRET_KEY segura en producción.")