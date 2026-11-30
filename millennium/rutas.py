"""Ubicaciones locales compartidas por el pipeline y la API."""

from pathlib import Path


RAIZ = Path(__file__).resolve().parents[1]
BASE = RAIZ / "hackathon-cis" if (RAIZ / "hackathon-cis").is_dir() else RAIZ
DATOS = BASE / "datos"
EXCEL = DATOS / "millennium-cuotas-y-pagos-1nov.xlsx"
CACHE_GPS = DATOS / "cache_gps"
SALIDA = BASE / "salida"
