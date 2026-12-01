# Millennium

Proyecto del reto Fintech de HACK[CIS] para estimar, por contrato y fecha de corte, el riesgo de que una cuota llegue a siete o más días de atraso en las próximas dos semanas. El análisis compara regresión logística con historial de pagos frente a pagos más telemetría GPS. La API local permite consultar probabilidades y alertas para revisión humana.

## Estructura del repositorio

| Ruta | Contenido |
|---|---|
| `backend/` | API FastAPI de predicciones y alertas. |
| `frontend/` | Interfaz de cobranzas con el agente de motivos y acciones (React + Vite). Ver [frontend/README.md](frontend/README.md). |
| `millennium/` | Cruce de datos, análisis exploratorio y entrenamiento. |
| `docs/` | [Arquitectura e instrucciones de la API](docs/ARQUITECTURA.md). |
| `datos/` | Excel y tablas de la empresa, junto con el caché GPS comprimido. Se guarda localmente. |
| `salida/` | Dataset armonizado, análisis, modelo entrenado, predicciones y alertas. Se guarda localmente. |
| `requirements.txt` | Dependencias del flujo completo. `requirements-backend.txt` instala las de la API. |

Ejecuta los módulos de `millennium/` con `python -m` desde la raíz del proyecto.

## Configuración en Windows

Ejecuta los comandos desde la raíz del proyecto en PowerShell. Si `python --version` muestra otra versión, usa la ruta de Python 3.13 para Windows al crear el entorno. Si `.venv-win` ya existe, puedes reutilizarlo.

```powershell
python --version
python -m venv .venv-win
.\.venv-win\Scripts\python.exe -m pip install -r .\requirements.txt
```

Crea `datos/` y coloca allí `millennium-cuotas-y-pagos-1nov.xlsx`. Si ya tienes los archivos GPS descargados, colócalos en `datos/cache_gps/`.

## Generar predicciones

Con el caché GPS disponible, ejecuta el análisis y el entrenamiento usando los datos locales.

```powershell
.\.venv-win\Scripts\python.exe -m millennium.cruce_millennium --completo
```

Para descargar la telemetría desde Millennium Tracker, usa `--descargar`. Este comando solicita la clave en la terminal y la pasa al proceso mediante `MILLENNIUM_API_KEY`.

```powershell
.\.venv-win\Scripts\python.exe -c "import getpass, os, runpy; os.environ['MILLENNIUM_API_KEY'] = getpass.getpass('Clave de Millennium: '); runpy.run_module('millennium.cruce_millennium', run_name='__main__', alter_sys=True)" --descargar --completo
```

Si tienes la tabla oficial `evaluacion`, guárdala en `datos/` y pásala al script para validar las claves y exportarlas en el orden de entrega.

```powershell
.\.venv-win\Scripts\python.exe -m millennium.cruce_millennium --completo --evaluacion .\datos\evaluacion.csv
```

El flujo genera `salida/predicciones.csv`, `salida/alertas.json` y los reportes de análisis y validación. El entrenamiento guarda el modelo y su preprocesamiento en `salida/modelo_mora.joblib`, que queda fuera de Git.

Para ejecutar cada etapa por separado, usa estos comandos en orden.

```powershell
.\.venv-win\Scripts\python.exe -m millennium.cruce_millennium
.\.venv-win\Scripts\python.exe -m millennium.analizar_millennium
.\.venv-win\Scripts\python.exe -m millennium.entrenar_millennium
```

## Consultar la API local

La API local lee `salida/predicciones.csv` y `salida/alertas.json`. Con ambos archivos generados, levanta el backend desde PowerShell.

```powershell
.\.venv-win\Scripts\python.exe -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

Abre [Swagger](http://127.0.0.1:8000/docs) para consultar el resumen, la lista de predicciones, el detalle por contrato y las alertas. Para mostrar datos de un lote nuevo, reinicia el servidor después de generarlo.

## Archivos de GitHub

El repositorio publica el código, la documentación y las dependencias. `.gitignore` excluye `datos/`, `salida/`, el entorno virtual y los archivos locales de credenciales. Guarda el Excel, las tablas adicionales, el caché GPS y las salidas del modelo en esas carpetas locales.
