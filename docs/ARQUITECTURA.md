# Arquitectura del producto Millennium

El pipeline calcula probabilidades de mora por contrato y fecha de corte. La API entrega esas probabilidades y las alertas priorizadas a la futura interfaz de cobranzas. Cada alerta incluye un motivo y una acción sugerida para revisión humana.

## Flujo de datos

```mermaid
flowchart LR
    A["Excel de cuotas y caché GPS"] --> B["Cruce de datos"]
    B --> C["Dataset por contrato y corte"]
    C --> D["Entrenamiento y predicción por lote"]
    D --> E["predicciones.csv y alertas.json"]
    E --> F["API FastAPI en backend/"]
    F --> G["Futura interfaz de cobranzas en frontend/"]
```

1. `millennium/cruce_millennium.py` combina el Excel privado y `datos/cache_gps/`. Produce un dataset con una fila por contrato y fecha de corte.
2. `millennium/entrenar_millennium.py` calcula las probabilidades y genera `salida/predicciones.csv` y `salida/alertas.json`. Cada fila de predicción se identifica por el contrato y el corte.
3. `backend/app.py` carga ambos archivos al iniciar, valida su consistencia y los mantiene en memoria para las consultas. Usa `id_contrato` en sus respuestas y reconoce `codigo_cliente` en los archivos existentes. `frontend/` queda reservado para la interfaz que consumirá estas rutas.

Las predicciones disponibles corresponden a los 492 contratos derivados del Excel para el 1 de noviembre de 2026. La tabla oficial `evaluacion` determina las claves de la entrega. `estados_semanales` permite contrastar las etiquetas históricas reconstruidas desde el Excel.

## Contrato de la API

| Ruta | Respuesta |
|---|---|
| `GET /salud` | Estado de la carga de datos. |
| `GET /api/v1/resumen` | Totales de predicciones y alertas, fechas de corte disponibles y corte más reciente. |
| `GET /api/v1/predicciones` | Predicciones ordenadas por probabilidad descendente. Acepta `id_contrato`, `fecha_corte` y `probabilidad_min`. |
| `GET /api/v1/predicciones/{id_contrato}` | Predicción más reciente del contrato o predicción del corte indicado con `fecha_corte`. |
| `GET /api/v1/alertas` | Alertas en orden de prioridad. Acepta `id_contrato` y `fecha_corte`. |

Los listados incluyen `total`, `limit`, `offset` e `items`. `total` cuenta las filas que cumplen los filtros antes de paginar. El máximo de `limit` es 200 y el valor predeterminado es 50. Las fechas usan `AAAA-MM-DD` y las probabilidades van de 0 a 1.

El detalle devuelve `404` si falta el contrato o el corte solicitado. Los parámetros inválidos devuelven `422` y los archivos de entrada ausentes, inválidos o inconsistentes dejan la API en `503`.

## Ejecución local

Desde la carpeta `HackCis`, instala las dependencias del backend y levanta el servidor en la interfaz local.

```powershell
.\.venv-win\Scripts\python.exe -m pip install -r .\requirements-backend.txt
.\.venv-win\Scripts\python.exe -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

La documentación interactiva está en [Swagger UI](http://127.0.0.1:8000/docs). Desde otra terminal puedes consultar el estado, el resumen y las cinco primeras predicciones.

```powershell
Invoke-RestMethod 'http://127.0.0.1:8000/salud'
Invoke-RestMethod 'http://127.0.0.1:8000/api/v1/resumen'
Invoke-RestMethod 'http://127.0.0.1:8000/api/v1/predicciones?fecha_corte=2026-11-01&limit=5'
```

Para actualizar las predicciones, ejecuta `.\.venv-win\Scripts\python.exe -m millennium.cruce_millennium --completo` y reinicia el servidor cuando termine. El servidor usa en cada arranque los archivos generados por el último lote disponible. Mantén la API en `127.0.0.1` mientras trabajes con los datos confidenciales del reto.
