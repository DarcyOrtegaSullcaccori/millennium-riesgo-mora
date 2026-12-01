# Frontend · interfaz de cobranzas

Herramienta para el analista de cobranza de Millennium. Muestra:
- qué contratos pueden llegar a 7 o más días de atraso en las próximas dos semanas;
- por qué, según los pagos y el uso del vehículo;
- qué hacer con cada uno.

El agente de cobranza propone el motivo, la acción y el guion de llamada o WhatsApp. **Una persona aprueba cada caso:** ninguna acción se aplica sola.

## Ejecutar

Se necesita Node 20 o superior. Desde `frontend/`:

```powershell
npm install
npm run dev
```

Se abre en <http://127.0.0.1:5173>. Solo escucha en esta computadora, porque los datos del reto no deben exponerse en la red.

## De dónde salen los datos

Al abrir, la interfaz busca en este orden:

1. **La API del equipo** (`backend/app.py`): predicciones y alertas oficiales. Vite la expone en `/api` mediante un proxy hacia `127.0.0.1:8000`. Levántala con:
   ```powershell
   .\.venv-win\Scripts\python.exe -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
   ```
2. **Los archivos locales del pipeline**, para el detalle de cada contrato: `salida/dataset_modelo.csv`, `salida/cuotas_limpias.csv` y el caché GPS de `datos/cache_gps/`.
   - Durante el desarrollo, el servidor de Vite los lee y los sirve en `/local/`, solo a esta computadora y sin coordenadas.
   - Si la API no está levantada, también lee de ahí `salida/predicciones.csv` y `salida/alertas.json`.
3. **Datos de demostración**, si no encuentra nada de lo anterior. Los genera el navegador con una semilla fija y la interfaz indica que son de demostración.

También se pueden arrastrar los archivos en **Ajustes → Datos**. Ningún dato del reto se guarda en el repositorio (Ley 29733).

## Vistas

| Vista | Para qué sirve |
|---|---|
| Resumen | La semana de un vistazo: alertas, anticipación frente al modelo de solo pagos, uso de la flota, vencimientos y el agente |
| Alertas | Lista filtrable. Exporta la lista o el CSV del reto (`codigo_cliente, fecha_corte, probabilidad`) |
| Contrato | Uso del vehículo y cuotas en la misma línea de tiempo, por qué está en riesgo y la propuesta del agente |
| Gestión | Tablero por estado: por revisar, por contactar, contactado, promesa, escalado y cerrado |
| Señales | Curva de captura (con GPS contra solo pagos), lo que mira el modelo y el hallazgo |
| Ajustes | Reglas del agente (para el cambio de regla de negocio), fuente de datos y privacidad |

Atajos de teclado: **R** abre la revisión; dentro de ella, **A** aprueba, **S** salta, **E** edita y **Esc** cierra.

## Agente de cobranza

`src/agente/` es determinista: reglas y plantillas, sin LLM.
- Recibe cada alerta del modelo (probabilidad y la variable con mayor aporte).
- La traduce a un motivo en lenguaje de cobranza, una acción, un guion y una prioridad.
- Habla del vehículo y del contrato, nunca de la conducta del titular.
- No propone bloqueos ni sanciones, y tiene una salvaguarda que los filtra.
- Las variables de conducción (velocidad, choques) no se usan.

Las reglas se ajustan en **Ajustes** o en `src/agente/reglas.ts`.

## Stack

Vite, React 18, TypeScript, Tailwind CSS 4, Motion (animaciones) y lucide-react. Los gráficos están hechos en SVG propio.
