"""Cruce de cuotas (Excel) con recorrido GPS (API Millennium Tracker).

  python -m millennium.cruce_millennium                         limpia, valida y cruza lo ya descargado
  python -m millennium.cruce_millennium --descargar --semanas 6  descarga las 6 semanas recientes y cruza
  python -m millennium.cruce_millennium --descargar              descarga todo y cruza
  python -m millennium.cruce_millennium --completo               cruza, analiza, entrena y exporta

La descarga se puede cortar (Ctrl+C) y relanzar usando lo guardado en datos/cache_gps/.

Salidas en salida/:
  dataset_modelo.csv     una fila por contrato y corte: variables y etiqueta para las dos semanas siguientes
  gps_semanal.csv        una fila por unidad y semana descargada
  diccionario_datos.csv  qué es cada columna de dataset_modelo.csv
  cuotas_limpias.csv     Excel con tipos corregidos (revela resultados: no usar como entrada)
  reporte_validacion.md  controles de calidad
"""
import argparse
import gzip
import json
import os
import re
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import requests

from .rutas import BASE, CACHE_GPS, EXCEL, SALIDA


BASE_URL = "https://millenniumtracker.com/api/integrations/v1/code"

CORTE = pd.Timestamp("2026-11-01")            # último día con pagos observados
INICIO_PREDICCION = pd.Timestamp("2026-11-02")
# Los extremos consultables (31/08 y 01/11) están vacíos en todas las unidades.
INICIO_GPS = pd.Timestamp("2026-09-01")
FIN_GPS = pd.Timestamp("2026-10-31")
UMBRAL_DIAS = 7
HORIZONTE_DIAS = 14
VENTANA_GPS_DIAS = 7
OBJETIVO = f"moroso_{UMBRAL_DIAS}d"

COLUMNAS = {
    "Código de cliente": "cliente",
    "Código de unidad (API)": "unidad",
    "N° de cuota": "n_cuota",
    "Fecha esperada de pago": "fecha_esperada",
    "N° de pagos": "n_pagos",
    "Fecha del primer pago": "fecha_primer_pago",
    "Fecha en que se completó": "fecha_completada",
    "Días hasta el primer pago": "dias_primer_pago",
    "Días de atraso (hasta completar)": "dias_atraso",
    "Comentario": "comentario",
}
EVENTOS = ["unplugged", "offline_duration", "overspeed", "manipulacion",
           "energia_desconectada", "bateria", "choque", "brusco"]
EVENTOS_MODELO = [e for e in EVENTOS if e not in {"manipulacion", "bateria"}]


def cargar():
    df = pd.read_excel(EXCEL, sheet_name="Cuotas y pagos")
    faltan = set(COLUMNAS) - set(df.columns)
    if faltan:
        raise SystemExit(f"Faltan columnas en el Excel: {faltan}")
    df = df[list(COLUMNAS)].rename(columns=COLUMNAS)
    for c in ["fecha_esperada", "fecha_primer_pago", "fecha_completada"]:
        # textos como «Sin pagos al 1 nov» pasan a vacío
        df[c] = pd.to_datetime(df[c].where(df[c].map(lambda x: not isinstance(x, str))))
    for c in ["dias_primer_pago", "dias_atraso"]:
        df[c] = pd.to_numeric(df[c], errors="coerce")  # «No aplica» -> vacío
    for c in ["cliente", "unidad"]:
        df[c] = df[c].str.strip()
    df["comentario"] = df["comentario"].fillna("")
    return df.sort_values(["cliente", "fecha_esperada", "n_cuota"]).reset_index(drop=True)


def validar(df):
    """Cuenta filas que incumplen cada regla. No corrige nada en silencio."""
    primer = (df.fecha_primer_pago - df.fecha_esperada).dt.days
    atraso = (df.fecha_completada - df.fecha_esperada).dt.days
    salto = df.groupby("cliente").fecha_esperada.diff().dt.days
    salto_n = df.groupby("cliente").n_cuota.diff()
    reglas = {
        "Cuota duplicada (cliente + n°)": df.duplicated(["cliente", "n_cuota"]),
        "Cliente con más de una unidad": df.groupby("cliente").unidad.transform("nunique") > 1,
        "Unidad con más de un cliente": df.groupby("unidad").cliente.transform("nunique") > 1,
        "Código de unidad con formato inválido": ~df.unidad.str.fullmatch(r"[A-Z]{6}\d{4}"),
        "Fecha esperada fuera de 31/08 - 15/11": ~df.fecha_esperada.between("2026-08-31", "2026-11-15"),
        "Pago posterior al corte": (df.fecha_primer_pago > CORTE) | (df.fecha_completada > CORTE),
        "0 pagos pero con fecha de pago": (df.n_pagos == 0) & df.fecha_primer_pago.notna(),
        "Con pagos pero sin fecha del primero": (df.n_pagos > 0) & df.fecha_primer_pago.isna(),
        "Completada antes del primer pago": df.fecha_completada < df.fecha_primer_pago,
        "Días hasta primer pago no cuadran": df.dias_primer_pago.notna() & (df.dias_primer_pago != primer),
        "Días de atraso no cuadran": df.dias_atraso.notna() & (df.dias_atraso != atraso),
        "Refinanciada con pagos": (df.comentario == "Refinanciada") & (df.n_pagos > 0),
        "Cuotas consecutivas no separadas 7 días": (salto_n == 1) & (salto != 7),
    }
    return {nombre: int(m.sum()) for nombre, m in reglas.items()}


def historial_pagos(df, cortes):
    """Variables de pago usando solo lo conocido antes del momento de predecir."""
    filas = {}
    por_cliente = df.groupby("cliente", sort=False)
    for cliente, predicciones in cortes.groupby("id_contrato", sort=False):
        g = por_cliente.get_group(cliente)
        siguiente = dict(zip(g.n_cuota, g.fecha_primer_pago))
        for i, t in predicciones.momento_prediccion.items():
            prev = g[g.fecha_esperada < t]
            hecha = prev.fecha_completada < t
            atraso = (prev.fecha_completada - prev.fecha_esperada).dt.days[hecha]
            # refinanciada: sin pagos y la cuota siguiente ya se pagó antes de t
            refin = pd.Series(
                [pd.isna(p) or p >= t for p in prev.fecha_primer_pago], index=prev.index
            ) & pd.Series(
                [siguiente.get(n + 1, pd.NaT) < t for n in prev.n_cuota], index=prev.index
            )
            pend = prev[~hecha & ~refin]
            vencidas = len(atraso) + len(pend)
            filas[i] = {
                "hist_n_cuotas": len(prev),
                "hist_n_completadas": len(atraso),
                "hist_n_tardias_7d_o_mas": int((atraso >= UMBRAL_DIAS).sum()) if len(prev) else np.nan,
                "hist_atraso_prom_ult3": atraso.tail(3).mean() if len(atraso) else np.nan,
                "hist_atraso_prom": atraso.mean() if len(atraso) else np.nan,
                "hist_atraso_max": atraso.max() if len(atraso) else np.nan,
                "hist_atraso_ultima": atraso.iloc[-1] if len(atraso) else np.nan,
                "hist_pct_tardias": ((atraso > 0).sum() + len(pend)) / vencidas if vencidas else np.nan,
                "hist_n_pendientes": len(pend) if len(prev) else np.nan,
                "hist_dias_pendiente_max": (t - pend.fecha_esperada.min()).days if len(pend) else (0 if len(prev) else np.nan),
            }
    return pd.DataFrame.from_dict(filas, orient="index")


def cargar_gps():
    """Lee el caché: {unidad: {fecha: resumen_diario}}. Una fecha presente = descargada."""
    gps = {}
    for ruta in CACHE_GPS.glob("*.json.gz"):
        with gzip.open(ruta, "rt", encoding="utf-8") as f:
            d = json.load(f)
        gps.setdefault(d["unidad"], {}).update(d["dias"])
    return gps


def variables_gps(dias_unidad, t):
    """Compara dos semanas completas de domingo a sábado anteriores al corte."""
    def ventana(hasta):
        fechas = pd.date_range(end=hasta - pd.Timedelta(days=1), periods=VENTANA_GPS_DIAS)
        if fechas[0] < INICIO_GPS or fechas[-1] > FIN_GPS:
            return None
        datos = [dias_unidad.get(str(f.date())) for f in fechas]
        return datos if all(d is not None for d in datos) else None

    domingo_corte = t - pd.Timedelta(days=1)
    ult = ventana(domingo_corte)
    ant = ventana(domingo_corte - pd.Timedelta(days=VENTANA_GPS_DIAS))
    v = {"gps_disponible": int(ult is not None), "gps_previo_disponible": int(ant is not None)}
    if ant is not None:
        km_ant = [d["km"] for d in ant if d["puntos"] and d["km"] is not None]
        if km_ant:
            v["gps_km_por_dia_previo"] = float(np.mean(km_ant))
    if ult is None:
        return v
    con = [d for d in ult if d["puntos"]]
    v["gps_dias_con_reporte_7d"] = len(con)
    # sin reportes NO es cero kilómetros: queda vacío
    km = [d["km"] for d in con if d["km"] is not None]
    v["gps_km_7d"] = sum(km) if km else np.nan
    v["gps_horas_mov_7d"] = sum(d["horas_mov"] for d in con) if con else np.nan
    v["gps_horas_noche_7d"] = sum(d["horas_noche"] for d in con) if con else np.nan
    for e in EVENTOS_MODELO:
        v[f"gps_ev_{e}_7d"] = sum(d["eventos"].get(e, 0) for d in ult)
    media_previa = v.get("gps_km_por_dia_previo", 0)
    if km and media_previa > 0:
        v["gps_cambio_km"] = float(np.mean(km)) / media_previa - 1
    return v


def tabla_semanal(gps):
    filas = []
    inicio, fin = INICIO_GPS.date(), FIN_GPS.date()
    for unidad, dias in sorted(gps.items()):
        por_semana = {}
        for fecha, d in dias.items():
            f = date.fromisoformat(fecha)
            if not inicio <= f <= fin:
                continue
            por_semana.setdefault(f - timedelta(days=f.weekday()), []).append(d)
        for lunes, datos in sorted(por_semana.items()):
            con = [d for d in datos if d["puntos"]]
            km = [d["km"] for d in con if d["km"] is not None]
            fila = {"unidad": unidad, "semana_inicio": lunes,
                    "semana_iso": lunes.isocalendar()[1],
                    "dias_validos": len(datos), "dias_con_reporte": len(con),
                    "km": sum(km) if km else np.nan,
                    "horas_mov": sum(d["horas_mov"] for d in con) if con else np.nan,
                    "horas_noche": sum(d["horas_noche"] for d in con) if con else np.nan}
            for e in EVENTOS:
                fila[f"ev_{e}"] = sum(d["eventos"].get(e, 0) for d in datos)
            filas.append(fila)
    return pd.DataFrame(filas)


DESCRIPCIONES = {
    "id_contrato": ("llave", "Código anonimizado del contrato en el Excel"),
    "unidad": ("llave", "Código del vehículo en la API"),
    "fecha_corte": ("llave", "Último día de información admitida como entrada"),
    "momento_prediccion": ("llave", "Lunes que inicia el horizonte de predicción"),
    "conjunto": ("particion", "Entrenamiento, reserva temporal, validación, predicción o sin etiqueta"),
    "n_cuotas_objetivo": ("variable", "Cuotas programadas en las dos semanas siguientes"),
    "horizonte_primera_cuota_dias": ("variable", "Días hasta el primer vencimiento del horizonte"),
    "horizonte_ultima_cuota_dias": ("variable", "Días hasta el último vencimiento del horizonte"),
    "hist_n_cuotas": ("variable", "Cuotas anteriores en el archivo"),
    "hist_n_completadas": ("variable", "Cuotas anteriores ya cubiertas"),
    "hist_n_tardias_7d_o_mas": ("variable", f"Cuotas anteriores cubiertas con {UMBRAL_DIAS} o más días de atraso"),
    "hist_atraso_prom_ult3": ("variable", "Atraso promedio de las 3 últimas cubiertas (cuotas en orden de vencimiento)"),
    "hist_atraso_prom": ("variable", "Atraso promedio en días (negativo = adelantado)"),
    "hist_atraso_max": ("variable", "Mayor atraso en días"),
    "hist_atraso_ultima": ("variable", "Atraso de la última cuota cubierta"),
    "hist_pct_tardias": ("variable", "Proporción pagada tarde o aún pendiente"),
    "hist_n_pendientes": ("variable", "Cuotas vencidas sin cubrir"),
    "hist_dias_pendiente_max": ("variable", "Antigüedad en días de la pendiente más vieja"),
    "gps_disponible": ("control", "1 = los 7 días de domingo a sábado de la semana reciente están descargados dentro del rango observado"),
    "gps_previo_disponible": ("control", "1 = los 7 días de la semana anterior a la reciente están descargados dentro del rango observado"),
    "gps_dias_con_reporte_7d": ("variable", "Días con puntos GPS en la semana reciente de domingo a sábado"),
    "gps_km_7d": ("variable", "Km según odómetro en la semana reciente de domingo a sábado"),
    "gps_horas_mov_7d": ("variable", "Horas en movimiento en la semana reciente de domingo a sábado"),
    "gps_horas_noche_7d": ("variable", "Horas en movimiento de 22 a 5 h"),
    "gps_km_por_dia_previo": ("variable", "Km promedio por día con odómetro en la semana anterior a la reciente"),
    "gps_cambio_km": ("variable", "Cambio relativo de km por día con odómetro entre dos semanas completas"),
}


def diccionario(columnas, objetivo):
    filas = []
    for c in columnas:
        if c == objetivo:
            rol, texto = "objetivo", f"1 = al menos una cuota del horizonte alcanzó {UMBRAL_DIAS} o más días de atraso"
        elif c.startswith("gps_ev_"):
            rol, texto = "variable", f"Eventos «{c[7:-3]}» en la semana reciente de domingo a sábado"
        else:
            rol, texto = DESCRIPCIONES[c]
        filas.append({"columna": c, "rol": rol, "descripcion": texto})
    return pd.DataFrame(filas)


def preparar_cortes(df):
    """Una observación por contrato y lunes con vencimientos en las siguientes dos semanas."""
    un_dia = pd.Timedelta(days=1)
    horizonte = pd.Timedelta(days=HORIZONTE_DIAS)
    plazo_mora = pd.Timedelta(days=UMBRAL_DIAS)
    maduracion = horizonte - un_dia + plazo_mora
    # Se conserva el primer lunes con semana reciente completa aunque falte la semana anterior.
    historicos = pd.date_range(
        INICIO_GPS + pd.Timedelta(days=VENTANA_GPS_DIAS + 1), CORTE - maduracion, freq="W-MON"
    )
    inicio_validacion = max(historicos, default=None)

    atraso = (df.fecha_completada - df.fecha_esperada).dt.days
    tarde = df.fecha_completada.isna() | (atraso >= UMBRAL_DIAS)
    observable = (df.fecha_esperada + plazo_mora <= CORTE) & df.comentario.ne("Refinanciada")
    cuotas = df.assign(**{OBJETIVO: tarde.astype("Int64").where(observable)})
    primer_pago = df.groupby(["cliente", "n_cuota"]).fecha_primer_pago.min()

    filas = []
    for t in [*historicos, INICIO_PREDICCION]:
        if t == INICIO_PREDICCION:
            conjunto = "prediccion"
        elif t == inicio_validacion:
            conjunto = "validacion"
        elif t + maduracion < inicio_validacion:
            conjunto = "entrenamiento"
        else:
            conjunto = "reserva_temporal"

        futuras = cuotas[cuotas.fecha_esperada.between(t, t + horizonte, inclusive="left")].copy()
        futuras["horizonte_dias"] = (futuras.fecha_esperada - t).dt.days
        cortes = futuras.groupby("cliente", as_index=False).agg(
            unidad=("unidad", "first"),
            n_cuotas_objetivo=("n_cuota", "size"),
            horizonte_primera_cuota_dias=("horizonte_dias", "min"),
            horizonte_ultima_cuota_dias=("horizonte_dias", "max"),
            **{OBJETIVO: (OBJETIVO, "max")},
        ).rename(columns={"cliente": "id_contrato"})
        cortes = cortes.assign(fecha_corte=t - un_dia, momento_prediccion=t, conjunto=conjunto)
        if conjunto == "prediccion":
            cortes[OBJETIVO] = pd.Series(pd.NA, index=cortes.index, dtype="Int64")
        elif conjunto == "entrenamiento":
            refinanciadas = futuras.loc[futuras.comentario.eq("Refinanciada")]
            siguientes = pd.MultiIndex.from_arrays([refinanciadas.cliente, refinanciadas.n_cuota + 1])
            confirmadas = primer_pago.reindex(siguientes).lt(inicio_validacion).to_numpy()
            inciertos = refinanciadas.loc[~confirmadas, "cliente"]
            # Una cuota morosa confirmada basta para conservar la etiqueta positiva.
            cortes.loc[cortes.id_contrato.isin(inciertos) & cortes[OBJETIVO].eq(0), OBJETIVO] = pd.NA
        cortes.loc[cortes.conjunto.ne("prediccion") & cortes[OBJETIVO].isna(), "conjunto"] = "sin_etiqueta"
        filas.append(cortes)
    return pd.concat(filas, ignore_index=True)


def cruzar():
    SALIDA.mkdir(exist_ok=True)
    df = cargar()
    controles = validar(df)
    cortes = preparar_cortes(df)

    gps = cargar_gps()
    vgps = pd.DataFrame(
        [variables_gps(gps.get(r.unidad, {}), r.momento_prediccion) for r in cortes.itertuples()],
        index=cortes.index,
    )
    gps_columnas = [c for c in DESCRIPCIONES if c.startswith("gps_")] + [f"gps_ev_{e}_7d" for e in EVENTOS_MODELO]

    llaves = ["id_contrato", "unidad", "fecha_corte", "momento_prediccion", "conjunto"]
    plan = ["n_cuotas_objetivo", "horizonte_primera_cuota_dias", "horizonte_ultima_cuota_dias"]
    modelo = pd.concat([cortes[llaves + plan], historial_pagos(df, cortes),
                        vgps.reindex(columns=gps_columnas), cortes[[OBJETIVO]]], axis=1)

    assert not modelo.duplicated(["id_contrato", "fecha_corte"]).any(), "Debe haber una fila por contrato y corte"

    tabla_semanal(gps).to_csv(SALIDA / "gps_semanal.csv", index=False)
    diccionario(modelo.columns, OBJETIVO).to_csv(SALIDA / "diccionario_datos.csv", index=False)
    originales = list(COLUMNAS.values())
    df[originales].to_csv(SALIDA / "cuotas_limpias.csv", index=False)
    modelo.to_csv(SALIDA / "dataset_modelo.csv", index=False)

    resumen = modelo.groupby("conjunto").agg(
        cortes=("fecha_corte", "nunique"), filas=("id_contrato", "size"),
        etiquetadas=(OBJETIVO, "count"), morosos=(OBJETIVO, "sum"),
        con_gps=("gps_disponible", "sum"), con_gps_previo=("gps_previo_disponible", "sum"))
    lineas = ["# Reporte de validación", "",
              f"Cuotas de origen: {len(df)} · contratos: {df.cliente.nunique()} · unidades: {df.unidad.nunique()}",
              f"Filas de contrato y corte: {len(modelo)} · cortes: {modelo.fecha_corte.nunique()}",
              "", "## Controles (filas que incumplen)", ""]
    lineas += [f"- {k}: {v}" for k, v in controles.items()]
    lineas += ["", "## Conjuntos", "",
               "| conjunto | cortes | filas | etiquetadas | morosos | % morosos | con GPS reciente | con GPS previo |",
               "|---|---|---|---|---|---|---|---|"]
    for nombre, r in resumen.iterrows():
        pct = f"{100 * r.morosos / r.etiquetadas:.1f}" if r.etiquetadas else "-"
        morosos = int(r.morosos) if r.etiquetadas else "-"
        lineas.append(f"| {nombre} | {r.cortes} | {r.filas} | {r.etiquetadas} | {morosos} | {pct} | "
                      f"{int(r.con_gps)} | {int(r.con_gps_previo)} |")
    lineas += ["", "## Uso del dataset", "",
               f"- `{OBJETIVO}` vale 1 si alguna cuota evaluable del horizonte alcanza {UMBRAL_DIAS} o más días de atraso.",
               "- Se omiten las cuotas refinanciadas y sin plazo cumplido del cálculo histórico de la etiqueta.",
               "- El horizonte abarca 14 días desde el lunes de predicción. Se usa el domingo anterior como `fecha_corte`.",
               "- Para medir el desempeño, ajusta con `entrenamiento` y evalúa con `validacion`.",
               "- `reserva_temporal` guarda cortes cuyo plazo de mora completo supera el corte de validación.",
               "- Si una refinanciación aún era incierta al validar, se conserva la etiqueta de entrenamiento solo si otra cuota confirma la mora.",
               "- Las entradas del modelo están marcadas como `variable` en `diccionario_datos.csv`. Las de rol `control` sirven para auditar cobertura.",
               "- `cuotas_limpias.csv` contiene resultados de pago para auditar las etiquetas.",
               f"- El rango GPS observado va del {INICIO_GPS.date()} al {FIN_GPS.date()}. Se comparan semanas de domingo a sábado y se excluye el domingo de corte.",
               "- Los controles GPS requieren fechas dentro del rango observado y los siete días guardados. Los días con señal se cuentan aparte.",
               "- `gps_semanal.csv` mantiene semanas de lunes a domingo. `dias_validos` cuenta fechas guardadas dentro del rango observado.",
               "- Bloqueo, posible manipulación y batería se excluyen del modelo. Los conteos de alertas de la API se conservan para auditoría.",
               "- Un valor vacío representa información no disponible.",
               "- El Excel contiene los vencimientos vigentes y carece de un historial de reprogramaciones."]
    (SALIDA / "reporte_validacion.md").write_text("\n".join(lineas) + "\n", encoding="utf-8")
    print("\n".join(lineas))


LIMA = ZoneInfo("America/Lima")
LUNES = [date(2026, 8, 31) + timedelta(weeks=i) for i in range(9)]  # hasta el 1 nov


def clave_api():
    """Variable MILLENNIUM_API_KEY o, si no existe, la de cruce_data.py (no se copia aquí)."""
    if os.environ.get("MILLENNIUM_API_KEY"):
        return os.environ["MILLENNIUM_API_KEY"].strip()
    previo = BASE / "cruce_data.py"
    m = re.search(r'API_KEY = "([^"]+)"', previo.read_text()) if previo.exists() else None
    if not m:
        raise PermissionError("Falta la clave: export MILLENNIUM_API_KEY=...")
    return m.group(1)


def pedir(sesion, unidad, desde, pagina):
    params = {"from": f"{desde}T00:00:00-05:00",
              "to": f"{desde + timedelta(days=7)}T00:00:00-05:00",
              "limit": 2000, "page": pagina}
    error = "sin_respuesta"
    for intento in range(4):
        try:
            r = sesion.get(f"{BASE_URL}/{unidad}", params=params, timeout=180)
        except requests.RequestException as e:
            error = type(e).__name__
        else:
            if r.status_code == 200:
                return r.json()
            if r.status_code in (401, 403):
                raise PermissionError(f"{r.status_code}: revisa la clave de la API")
            error = f"http_{r.status_code}"
            if r.status_code == 429:
                time.sleep(int(r.headers.get("Retry-After", 15)))
                continue
            if r.status_code < 500:
                break
        time.sleep(3 * (intento + 1))
    raise RuntimeError(error)


def categoria(evento):
    tipo = evento.get("type")
    if tipo in ("unplugged", "offline_duration", "overspeed"):
        return tipo
    if tipo != "custom":
        return None
    m = unicodedata.normalize("NFKD", evento.get("message") or "").encode("ascii", "ignore").decode().lower()
    for patron, nombre in [("manipulacion", "manipulacion"), ("desconect|desconexion", "energia_desconectada"),
                           ("bateria", "bateria"), ("crash", "choque"), ("brusc", "brusco")]:
        if re.search(patron, m):
            return nombre
    return None


def numero(texto):
    m = re.search(r"-?\d+(\.\d+)?", str(texto or "").replace(",", ""))
    return float(m.group()) if m else None


def resumir(posiciones, eventos, desde):
    dias = {str(desde + timedelta(days=i)): {
        "puntos": 0, "km": None, "horas_mov": 0.0, "horas_noche": 0.0,
        "puntos_bloqueado": 0, "puntos_bloqueo_conocido": 0, "eventos": {}, "mensajes": {},
    } for i in range(7)}

    previo = odo_previo = None
    for p in sorted(posiciones, key=lambda x: x["t"]):
        t = datetime.fromisoformat(p["t"])
        d = dias.get(str(t.date()))
        if d is None:
            continue
        s = p.get("sensores") or {}
        d["puntos"] += 1
        vel = numero(p.get("s")) or 0
        if previo and vel > 0:
            seg = (t - previo).total_seconds()
            if 0 < seg <= 300:
                d["horas_mov"] += seg / 3600
                if t.hour >= 22 or t.hour < 5:
                    d["horas_noche"] += seg / 3600
        previo = t
        odo = numero(s.get("Odómetro Total"))
        if odo is not None:
            d["km"] = d["km"] or 0.0
            # se descartan retrocesos y saltos imposibles del odómetro
            if odo_previo is not None and 0 < odo - odo_previo <= 50:
                d["km"] += odo - odo_previo
            odo_previo = odo
        if "Bloqueo" in s:
            d["puntos_bloqueo_conocido"] += 1
            d["puntos_bloqueado"] += s["Bloqueo"] != "OFF"

    for e in eventos:
        # la hora de los eventos viene en UTC
        t = datetime.fromisoformat(e["time"]).replace(tzinfo=timezone.utc).astimezone(LIMA)
        d = dias.get(str(t.date()))
        if d is None:
            continue
        if e.get("type") == "custom":
            m = e.get("message") or ""
            d["mensajes"][m] = d["mensajes"].get(m, 0) + 1
        c = categoria(e)
        if c:
            d["eventos"][c] = d["eventos"].get(c, 0) + 1
    return dias


def descargar(unidad, desde):
    with requests.Session() as sesion:
        sesion.headers["X-API-Key"] = clave_api()
        datos = pedir(sesion, unidad, desde, 1)
        posiciones = {p["id"]: p for item in datos["historial"].get("items") or []
                      for p in item.get("positions") or []}
        bloque = datos["eventos"]
        eventos = list(bloque.get("items") or [])
        pagina = 1
        while bloque.get("hasMore"):
            pagina += 1
            bloque = pedir(sesion, unidad, desde, pagina)["eventos"]
            eventos += bloque.get("items") or []
    salida = {"unidad": unidad, "dias": resumir(posiciones.values(), eventos, desde)}
    destino = CACHE_GPS / f"{unidad}_{desde}.json.gz"
    temporal = destino.with_suffix(".tmp")
    with gzip.open(temporal, "wt", encoding="utf-8") as f:
        json.dump(salida, f)
    os.replace(temporal, destino)  # nunca quedan archivos a medias
    return len(posiciones), len(eventos)


def descargar_todo(a):
    CACHE_GPS.mkdir(parents=True, exist_ok=True)
    unidades = pd.read_excel(EXCEL, sheet_name="Cuotas y pagos")["Código de unidad (API)"].str.strip().unique()
    unidades = unidades[: a.unidades]
    tareas = [(u, s) for s in sorted(LUNES, reverse=True)[: a.semanas] for u in unidades
              if not (CACHE_GPS / f"{u}_{s}.json.gz").exists()]
    print(f"Pendientes: {len(tareas)} descargas (unidad x semana)")

    fallos, inicio = [], time.time()
    ex = ThreadPoolExecutor(a.hilos)
    futuros = {ex.submit(descargar, u, s): (u, s) for u, s in tareas}
    try:
        for n, f in enumerate(as_completed(futuros), 1):
            u, s = futuros[f]
            try:
                puntos, eventos = f.result()
                detalle = f"{puntos} puntos, {eventos} eventos"
            except PermissionError:
                raise
            except Exception as e:
                fallos.append((u, str(s), str(e)))
                detalle = f"FALLÓ ({e})"
            resta = (time.time() - inicio) / n * (len(tareas) - n) / 3600
            print(f"[{n}/{len(tareas)}] {u} {s}: {detalle} · faltan ~{resta:.1f} h", flush=True)
    finally:
        ex.shutdown(wait=False, cancel_futures=True)

    if fallos:
        pd.DataFrame(fallos, columns=["unidad", "semana", "error"]).to_csv(CACHE_GPS / "fallos.csv", index=False)
        print(f"{len(fallos)} fallos (ver {CACHE_GPS / 'fallos.csv'}). Vuelve a lanzar para reintentarlos.")


def main():
    ap = argparse.ArgumentParser(description="Cruce de cuotas con GPS")
    ap.add_argument("--descargar", action="store_true")
    ap.add_argument("--semanas", type=int, default=len(LUNES))
    ap.add_argument("--unidades", type=int)
    ap.add_argument("--hilos", type=int, default=8)
    ap.add_argument("--completo", action="store_true", help="Genera el análisis, las predicciones y las alertas")
    ap.add_argument("--evaluacion", type=Path, help="CSV o Excel oficial con los contratos y cortes de la entrega")
    a = ap.parse_args()
    if a.descargar:
        try:
            descargar_todo(a)
        except KeyboardInterrupt:
            print("\nDescarga cortada. Vuelve a ejecutar sin --descargar para cruzar lo guardado.")
            raise SystemExit(130)
    cruzar()
    if a.completo or a.evaluacion is not None:
        from .analizar_millennium import analizar
        from .entrenar_millennium import entrenar

        analizar()
        entrenar(evaluacion=a.evaluacion)


if __name__ == "__main__":
    main()
