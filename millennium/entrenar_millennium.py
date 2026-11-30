"""Compara modelos en el corte de validación y genera predicciones y alertas."""
import argparse
import json
from math import ceil
from pathlib import Path
from tempfile import TemporaryDirectory

import joblib
import numpy as np
import pandas as pd
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from .cruce_millennium import HORIZONTE_DIAS, OBJETIVO, UMBRAL_DIAS
from .rutas import SALIDA


LLAVES = ["id_contrato", "fecha_corte"]
CUPO_ALERTAS = 0.20
GPS_EXCLUIDAS = {"gps_pct_bloqueado_7d", "gps_ev_manipulacion_7d", "gps_ev_bateria_7d"}
VARIABLES_CUOTAS = {"n_cuotas_objetivo", "horizonte_primera_cuota_dias", "horizonte_ultima_cuota_dias"}
NOMBRES_MODELO = {"pagos": "Solo pagos", "pagos_gps": "Pagos más GPS"}
MOTIVOS = {
    "n_cuotas_objetivo": ("cuotas que vencen dentro del horizonte", "conteo"),
    "horizonte_primera_cuota_dias": ("días hasta la primera cuota", "conteo"),
    "horizonte_ultima_cuota_dias": ("días hasta la última cuota", "conteo"),
    "hist_n_cuotas": ("cuotas anteriores en el historial", "conteo"),
    "hist_n_completadas": ("cuotas anteriores cubiertas", "conteo"),
    "hist_n_tardias_7d_o_mas": ("cuotas anteriores cubiertas con 7 o más días de atraso", "conteo"),
    "hist_atraso_prom_ult3": ("días de atraso promedio en las últimas cuotas cubiertas", "valor"),
    "hist_atraso_prom": ("días de atraso promedio de las cuotas cubiertas", "valor"),
    "hist_atraso_max": ("días de atraso en el máximo histórico", "conteo"),
    "hist_atraso_ultima": ("días de atraso en la última cuota cubierta", "conteo"),
    "hist_pct_tardias": ("de las cuotas contabilizadas con atraso o pendientes", "porcentaje"),
    "hist_n_pendientes": ("cuotas anteriores pendientes al corte", "conteo"),
    "hist_dias_pendiente_max": ("días desde el vencimiento de la cuota pendiente más antigua", "conteo"),
    "gps_dias_con_reporte_7d": ("días con reporte GPS en la semana reciente", "conteo"),
    "gps_km_7d": ("km estimados en la semana reciente", "valor"),
    "gps_horas_mov_7d": ("horas estimadas de movimiento en la semana reciente", "valor"),
    "gps_horas_noche_7d": ("horas estimadas de movimiento nocturno en la semana reciente", "valor"),
    "gps_km_por_dia_previo": ("km diarios promedio en la semana anterior", "valor"),
    "gps_cambio_km": ("de variación en km por día frente a la semana anterior", "variacion"),
    "gps_ev_unplugged_7d": ("alertas de desconexión del rastreador en la semana reciente", "conteo"),
    "gps_ev_offline_duration_7d": ("alertas de periodos sin reporte en la semana reciente", "conteo"),
    "gps_ev_overspeed_7d": ("alertas de velocidad en la semana reciente", "conteo"),
    "gps_ev_energia_desconectada_7d": ("alertas de corte de energía en la semana reciente", "conteo"),
    "gps_ev_choque_7d": ("alertas de posible choque en la semana reciente", "conteo"),
    "gps_ev_brusco_7d": ("alertas de maniobras bruscas en la semana reciente", "conteo"),
}


def cargar_dataset(ruta, diccionario):
    datos = pd.read_csv(ruta, dtype={"id_contrato": "string"})
    requeridas = {*LLAVES, "conjunto", "momento_prediccion", OBJETIVO}
    if faltantes := requeridas.difference(datos.columns):
        raise ValueError(f"Faltan columnas en el dataset: {', '.join(sorted(faltantes))}")
    for columna in ("fecha_corte", "momento_prediccion"):
        datos[columna] = pd.to_datetime(datos[columna], format="%Y-%m-%d", errors="raise")
    if datos[[*LLAVES, "momento_prediccion"]].isna().any().any() or datos.duplicated(LLAVES).any():
        raise ValueError("Cada fila debe tener un contrato y corte únicos, con momento de predicción válido.")
    if not datos[OBJETIVO].dropna().isin([0, 1]).all():
        raise ValueError("La etiqueta de mora solo admite 0, 1 o vacío.")

    columnas = pd.read_csv(diccionario)
    variables = [c for c in columnas.loc[columnas.rol.eq("variable"), "columna"]
                 if c in datos and c in MOTIVOS and c not in GPS_EXCLUIDAS]
    datos[variables] = datos[variables].apply(pd.to_numeric, errors="raise").replace([np.inf, -np.inf], np.nan)
    return datos, variables


def dividir(datos):
    ent = datos.loc[datos.conjunto.eq("entrenamiento") & datos[OBJETIVO].notna()]
    val = datos.loc[datos.conjunto.eq("validacion") & datos[OBJETIVO].notna()]
    pred = datos.loc[datos.conjunto.eq("prediccion")]
    if ent[OBJETIVO].nunique() != 2 or val[OBJETIVO].nunique() != 2 or pred.empty:
        raise ValueError("Se necesitan ambas clases en entrenamiento y validación, y filas para predicción.")
    maduracion = pd.Timedelta(days=HORIZONTE_DIAS + UMBRAL_DIAS - 1)
    if ent.momento_prediccion.max() + maduracion > val.fecha_corte.min():
        raise ValueError("Hay etiquetas de entrenamiento que vencen después del corte de validación.")
    if datos["momento_prediccion"].le(datos["fecha_corte"]).any() or pred[OBJETIVO].notna().any():
        raise ValueError("El corte debe preceder a la predicción y sus filas deben estar sin etiqueta.")

    historico = datos.loc[
        datos.conjunto.isin(["entrenamiento", "reserva_temporal", "validacion"])
        & datos[OBJETIVO].notna()
        & (datos.momento_prediccion + maduracion).le(pred.fecha_corte.min())
    ]
    return ent, val, pred, historico


def ajustar(datos, columnas):
    modelo = Pipeline([
        ("mediana", SimpleImputer(strategy="median")),
        ("escala", StandardScaler()),
        ("logistica", LogisticRegression(C=0.1, max_iter=1000)),
    ])
    modelo.fit(datos[columnas], datos[OBJETIVO].astype(int))
    return modelo


def puntuar(modelo, columnas, datos):
    puntajes = datos[LLAVES].copy()
    puntajes["probabilidad"] = modelo.predict_proba(datos[columnas])[:, 1]
    return puntajes


def seleccionar_alertas(puntajes):
    cupo = ceil(len(puntajes) * CUPO_ALERTAS)
    return puntajes.sort_values(["probabilidad", *LLAVES], ascending=[False, True, True]).head(cupo)


def evaluar(puntajes, reales):
    top = seleccionar_alertas(puntajes)
    captados = int(reales.loc[top.index].sum())
    return {
        "cupo": len(top),
        "captados": captados,
        "total_morosos": int(reales.sum()),
        "recall_top": captados / reales.sum(),
        "precision_top": captados / len(top),
        "auc_roc": roc_auc_score(reales, puntajes.probabilidad),
        "precision_promedio": average_precision_score(reales, puntajes.probabilidad),
        "brier": brier_score_loss(reales, puntajes.probabilidad),
    }


def alinear_evaluacion(puntajes, ruta):
    if ruta is None:
        return puntajes.copy(), "codigo_cliente"
    if ruta.suffix.lower() in {".xlsx", ".xlsm"}:
        evaluacion = pd.read_excel(ruta, dtype="string")
    elif ruta.suffix.lower() == ".csv":
        evaluacion = pd.read_csv(ruta, dtype="string")
    else:
        raise ValueError("Usa un archivo CSV o Excel para la tabla evaluacion.")
    identificador = next((c for c in ("id_contrato", "codigo_cliente") if c in evaluacion), None)
    if evaluacion.empty or identificador is None or "fecha_corte" not in evaluacion:
        raise ValueError("La tabla evaluacion debe incluir un identificador de contrato y fecha_corte.")

    llaves = evaluacion[[identificador, "fecha_corte"]].rename(columns={identificador: "id_contrato"})
    llaves["id_contrato"] = llaves.id_contrato.str.strip().replace("", pd.NA)
    detalle_fecha = llaves.fecha_corte.str.strip()
    iso = detalle_fecha.str.match(r"^\d{4}-\d{2}-\d{2}(?:[ T]00:00:00)?$", na=False)
    fechas = pd.to_datetime(detalle_fecha.where(iso).str.slice(0, 10), format="%Y-%m-%d", errors="coerce")
    fechas_no_iso = pd.to_datetime(detalle_fecha.where(~iso), dayfirst=True, format="mixed", errors="coerce")
    llaves["fecha_corte"] = fechas.fillna(fechas_no_iso).dt.normalize()
    if llaves.isna().any().any() or llaves.duplicated().any():
        raise ValueError("La tabla evaluacion contiene fechas o identificadores faltantes o filas duplicadas.")

    seleccion = llaves.merge(puntajes.assign(indice_fila=puntajes.index), on=LLAVES, how="left", validate="1:1")
    faltantes = int(seleccion.probabilidad.isna().sum())
    if faltantes:
        raise ValueError(f"Hay {faltantes} filas de evaluacion sin predicción para su contrato y corte.")
    return seleccion.set_index("indice_fila")[[*LLAVES, "probabilidad"]], identificador


def motivo_observado(variable, valor):
    nombre, formato = MOTIVOS[variable]
    texto_valor = {
        "conteo": f"{valor:.0f}",
        "valor": f"{valor:.2f}",
        "porcentaje": f"{valor:.0%}",
        "variacion": f"{valor:+.0%}",
    }[formato].replace(".", ",")
    return f"{texto_valor} {nombre}. Este valor elevó la estimación frente a la mediana de ajuste."


def generar_alertas(modelo, columnas, pred, puntajes):
    priorizados = seleccionar_alertas(puntajes)
    observados = pred.loc[priorizados.index, columnas]
    imputador = modelo.named_steps["mediana"]
    escala = modelo.named_steps["escala"]
    coeficientes = modelo.named_steps["logistica"].coef_[0]
    contrib = (imputador.transform(observados) - imputador.statistics_) / escala.scale_ * coeficientes
    contrib = np.where(observados.notna().to_numpy() & (contrib > 0), contrib, 0.0)
    alertas = []
    for prioridad, ((_, fila), aportes, valores) in enumerate(
        zip(priorizados.iterrows(), contrib, observados.to_numpy()), start=1
    ):
        mejor = int(aportes.argmax())
        variable = columnas[mejor] if aportes[mejor] > 0 else None
        motivo = (motivo_observado(variable, valores[mejor]) if variable else
                  "El contrato quedó en el grupo de mayor riesgo según el puntaje del modelo.")
        accion = "Revisar el saldo y los vencimientos. Si corresponde, enviar un recordatorio por el canal habitual."
        if variable and variable.startswith("gps_"):
            accion = "Verificar la calidad del reporte GPS y revisar el estado de pagos antes de decidir un contacto."
        elif variable in {"hist_n_pendientes", "hist_dias_pendiente_max"}:
            accion = "Confirmar el saldo pendiente y, si corresponde, conversar sobre una fecha de regularización."
        alertas.append({
            "codigo_cliente": str(fila.id_contrato),
            "fecha_corte": fila.fecha_corte.date().isoformat(),
            "probabilidad": round(float(fila.probabilidad), 10),
            "prioridad": prioridad,
            "motivo": motivo,
            "variable": variable,
            "accion": accion,
            "requiere_revision_humana": True,
        })
    return alertas


def escribir_reporte(ruta, metricas, elegido, columnas, ent, val, historico, predicciones, alertas, evaluacion):
    def periodo(fechas):
        return ", ".join(f.date().isoformat() for f in sorted(fechas.unique()))

    lineas = [
        "# Modelado y validación temporal", "",
        f"El ajuste comparativo usó {len(ent)} observaciones de los cortes {periodo(ent.fecha_corte)}.",
        f"Ambos modelos se evaluaron con las mismas {len(val)} observaciones del corte {periodo(val.fecha_corte)}.",
        "La regresión logística usa regularización con `C=0.1`. La imputación por mediana y el escalado se ajustan con el entrenamiento.",
        "El modelo de pagos incluye el historial y el calendario futuro conocido al corte.",
        "Los indicadores de cobertura GPS se conservan para auditar las ventanas. El análisis de riesgo excluye las señales de bloqueo, manipulación y batería.", "",
        "| Modelo | Alertas | Morosos captados | Cobertura del top 20 % | Precisión del top 20 % | AUC-ROC | Precisión promedio | Brier |",
        "|---|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for modelo, m in metricas.items():
        lineas.append(f"| {NOMBRES_MODELO[modelo]} | {m['cupo']} | {m['captados']}/{m['total_morosos']} | "
                      f"{m['recall_top']:.1%} | {m['precision_top']:.1%} | {m['auc_roc']:.3f} | "
                      f"{m['precision_promedio']:.3f} | {m['brier']:.3f} |")
    diferencia = metricas["pagos_gps"]["captados"] - metricas["pagos"]["captados"]
    lineas += [
        "", f"La diferencia al añadir GPS fue de {diferencia:+d} morosos captados en este corte.",
        f"Se seleccionó **{NOMBRES_MODELO[elegido]}** según la cantidad de morosos captados en el cupo. "
        "En caso de empate se prefiere el modelo de pagos.",
        "Esta comparación corresponde a un único corte histórico. Las probabilidades son estimaciones del modelo.",
        "El cupo se redondea hacia arriba al 20 % de las filas y los empates se ordenan por contrato y fecha de corte.",
        "", "## Predicciones y alertas", "",
        f"El modelo seleccionado se reajustó sobre {len(historico)} observaciones cuyas etiquetas habían madurado al corte de predicción.",
        "`modelo_mora.joblib` guarda el modelo ajustado, su preprocesamiento y las variables de entrada en orden.",
        f"Se generaron {len(predicciones)} predicciones y {len(alertas)} alertas para revisión humana.",
        ("Los contratos y fechas se cruzaron con la tabla `evaluacion` indicada." if evaluacion else
         "El CSV usa las filas de predicción del Excel. La coincidencia con `evaluacion` queda por confirmar."),
        "Cada alerta muestra la señal observada con el mayor aporte positivo al puntaje relativo a la mediana de ajuste. "
        "Ese aporte mide cómo cambia el puntaje dentro del modelo.",
        "Las etiquetas históricas se derivan del Excel de cuotas y pagos.",
        "", "## Variables del modelo seleccionado", "",
        *[f"- `{columna}`" for columna in columnas],
        "", "## Reproducir", "",
        "Ejecuta `python -m millennium.entrenar_millennium` después de regenerar el cruce. Usa `--evaluacion <archivo>` "
        "para filtrar y ordenar las predicciones según la tabla oficial, conservando su nombre de identificador.",
    ]
    ruta.write_text("\n".join(lineas) + "\n", encoding="utf-8")


def entrenar(dataset=SALIDA / "dataset_modelo.csv", evaluacion=None, salida=SALIDA):
    datos, variables = cargar_dataset(dataset, dataset.with_name("diccionario_datos.csv"))
    ent, val, pred, historico = dividir(datos)
    utilizables = [c for c in variables if ent[c].nunique() > 1]
    pagos = [c for c in utilizables if c.startswith("hist_") or c in VARIABLES_CUOTAS]
    gps = [c for c in utilizables if c.startswith("gps_")]
    if not pagos or not gps:
        raise ValueError("La comparación requiere variables de pagos y GPS con datos en entrenamiento.")
    columnas = {"pagos": pagos, "pagos_gps": [*pagos, *gps]}
    metricas = {}
    for nombre, campos in columnas.items():
        modelo = ajustar(ent, campos)
        metricas[nombre] = evaluar(puntuar(modelo, campos, val), val[OBJETIVO].astype(int))

    elegido = "pagos"
    if metricas["pagos_gps"]["captados"] > metricas["pagos"]["captados"]:
        elegido = "pagos_gps"
    campos = columnas[elegido]
    modelo = ajustar(historico, campos)
    puntajes, identificador = alinear_evaluacion(puntuar(modelo, campos, pred), evaluacion)
    alertas = generar_alertas(modelo, campos, pred, puntajes)
    predicciones = puntajes.rename(columns={"id_contrato": identificador})
    salida.mkdir(parents=True, exist_ok=True)

    ruta_modelo = salida / "modelo_mora.joblib"
    with TemporaryDirectory(prefix=".modelo-", dir=salida) as temporal:
        modelo_temporal = Path(temporal) / ruta_modelo.name
        joblib.dump({
            "pipeline": modelo,
            "variables": campos,
            "nombre_modelo": elegido,
            "fecha_corte": pred.fecha_corte.min().date().isoformat(),
        }, modelo_temporal)
        modelo_temporal.replace(ruta_modelo)

    predicciones.to_csv(salida / "predicciones.csv", index=False, float_format="%.10f", date_format="%Y-%m-%d")
    (salida / "alertas.json").write_text(
        json.dumps(alertas, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8"
    )
    escribir_reporte(salida / "reporte_modelo.md", metricas, elegido, campos, ent, val, historico,
                     predicciones, alertas, evaluacion)
    print(f"{len(predicciones)} predicciones, {len(alertas)} alertas, modelo {NOMBRES_MODELO[elegido]}.")
    print(f"Modelo guardado en {ruta_modelo}")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, default=SALIDA / "dataset_modelo.csv")
    parser.add_argument("--evaluacion", type=Path, help="CSV o Excel con contratos y cortes oficiales")
    parser.add_argument("--salida", type=Path, default=SALIDA)
    args = parser.parse_args(argv)
    try:
        entrenar(dataset=args.dataset, evaluacion=args.evaluacion, salida=args.salida)
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
