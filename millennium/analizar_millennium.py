"""Resume cobertura, distribución y mora a partir del cruce local."""

import argparse

import pandas as pd

from .rutas import SALIDA


VARIABLES = {
    "hist_n_tardias_7d_o_mas": "Cuotas previas completadas con 7 o más días de atraso",
    "hist_n_pendientes": "Cuotas pendientes al corte",
    "gps_dias_con_reporte_7d": "Días con puntos GPS",
    "gps_km_7d": "Kilómetros de la ventana reciente",
    "gps_horas_mov_7d": "Horas en movimiento",
    "gps_cambio_km": "Cambio relativo de km diarios",
}


def numero(valor, decimales=1):
    if pd.isna(valor):
        return "—"
    return f"{valor:.{decimales}f}".replace(".", ",")


def porcentaje(proporcion):
    return "—" if pd.isna(proporcion) else f"{numero(100 * proporcion)} %"


def entero(valor):
    return f"{valor:,}".replace(",", ".")


def tabla(encabezados, filas):
    def linea(celdas):
        return "| " + " | ".join(map(str, celdas)) + " |"

    return [linea(encabezados), linea(["---"] * len(encabezados)), *map(linea, filas)]


def graficar(cortes):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    etiquetas = [fecha.strftime("%d/%m") for fecha, _ in cortes]
    posiciones = list(range(1, len(cortes) + 1))
    fig, (actividad, cobertura) = plt.subplots(2, 1, figsize=(9, 6.2), sharex=True, layout="constrained")

    cajas = actividad.boxplot(
        [filas["gps_km_7d"].dropna() for _, filas in cortes], positions=posiciones,
        widths=0.45, showfliers=False, patch_artist=True, medianprops={"color": "#172b4d", "linewidth": 1.6},
    )
    for caja, (_, filas) in zip(cajas["boxes"], cortes):
        caja.set_facecolor("#f2b46b" if filas.conjunto.eq("prediccion").any() else "#9acbd5")
    actividad.set_ylabel("Km registrados en 7 días")
    actividad.set_title("Distribución de kilómetros por fecha de corte", loc="left")

    cobertura.plot(posiciones, [100 * f.gps_disponible.mean() for _, f in cortes],
                   marker="o", color="#005c72", label="Ventana reciente")
    cobertura.plot(posiciones, [100 * f.gps_previo_disponible.mean() for _, f in cortes],
                   marker="s", linestyle="--", color="#943a00", label="Ventana anterior")
    cobertura.set(ylim=(-5, 105), ylabel="Ventana disponible (%)", xlabel="Fecha de corte de 2026")
    cobertura.set_xticks(posiciones)
    cobertura.set_xticklabels(etiquetas)
    cobertura.legend(loc="lower right", frameon=False)
    for eje in (actividad, cobertura):
        eje.grid(axis="y", color="#dde3e8")
        eje.set_axisbelow(True)
        eje.spines[["top", "right"]].set_visible(False)

    fig.savefig(SALIDA / "eda_cobertura.png", dpi=170)
    plt.close(fig)


def analizar(grafico=True):
    modelo = pd.read_csv(SALIDA / "dataset_modelo.csv", parse_dates=["fecha_corte"])
    semanal = pd.read_csv(SALIDA / "gps_semanal.csv", parse_dates=["semana_inicio"])
    if "dias_validos" not in semanal:
        raise SystemExit("Regenera el cruce para obtener la columna dias_validos de gps_semanal.csv.")
    cortes = list(modelo.groupby("fecha_corte", sort=True))
    if not cortes:
        raise SystemExit("El dataset_modelo.csv está vacío.")

    por_corte = []
    for fecha, filas in cortes:
        dias = filas.gps_dias_con_reporte_7d
        km = filas.gps_km_7d
        por_corte.append((
            fecha.date(), len(filas), int(filas.moroso_7d.count()), porcentaje(filas.moroso_7d.mean()),
            porcentaje(filas.gps_disponible.mean()), porcentaje(filas.gps_previo_disponible.mean()),
            porcentaje(filas.gps_cambio_km.notna().mean()),
            f"{int(dias.eq(7).sum())}/{dias.count()}", numero(km.mean()), numero(km.median()),
        ))

    por_semana = []
    for semana, filas in semanal.groupby("semana_inicio", sort=True):
        minimo, maximo = filas.dias_validos.min(), filas.dias_validos.max()
        rango = minimo if minimo == maximo else f"{minimo}–{maximo}"
        dias_validos = filas.dias_validos.sum()
        cobertura = filas.dias_con_reporte.sum() / dias_validos if dias_validos else float("nan")
        por_semana.append((semana.date(), filas.unidad.nunique(), rango, porcentaje(cobertura), numero(filas.km.median())))

    desarrollo = modelo.loc[modelo.conjunto.eq("entrenamiento") & modelo.moroso_7d.notna()]
    con_mora = desarrollo.loc[desarrollo.moroso_7d.eq(1)]
    sin_mora = desarrollo.loc[desarrollo.moroso_7d.eq(0)]

    diferencias = []
    for campo, nombre in VARIABLES.items():
        precision = 3 if campo == "gps_cambio_km" else 1
        diferencias.append((nombre, numero(sin_mora[campo].median(), precision), int(sin_mora[campo].count()),
                            numero(con_mora[campo].median(), precision), int(con_mora[campo].count())))

    faltantes = []
    variables = [c for c in modelo if c.startswith(("hist_", "gps_"))]
    prediccion = modelo.loc[modelo.conjunto.eq("prediccion")]
    media_pred = prediccion.gps_km_7d.mean()
    media_val = modelo.loc[modelo.conjunto.eq("validacion"), "gps_km_7d"].mean()
    hallazgos = []
    if pd.notna(media_pred) and media_val > 0:
        hallazgos.append(f"La media semanal es de **{numero(media_pred)} km** en predicción y **{numero(media_val)} km** "
                         f"en validación. La diferencia relativa entre cortes es de **{porcentaje(media_pred / media_val - 1)}**.")
    sin_semana_anterior = modelo.loc[modelo.gps_previo_disponible.eq(0), "fecha_corte"]
    if not sin_semana_anterior.empty:
        fechas = ", ".join(fecha.strftime("%d/%m/%Y") for fecha in sin_semana_anterior.unique())
        hallazgos.append(f"La ventana GPS anterior está incompleta en **{entero(len(sin_semana_anterior))}** filas. "
                         f"Fechas de corte afectadas ({fechas}).")
    sin_senal = (prediccion.gps_disponible.eq(1) & prediccion.gps_dias_con_reporte_7d.eq(0)).sum()
    if sin_senal:
        hallazgos.append(f"En predicción, **{entero(sin_senal)}** vehículos carecen de señal en los siete días de la ventana reciente, "
                         "aunque esa ventana está disponible en el caché.")
    for campo in sorted(variables, key=lambda c: (-int(modelo[c].isna().sum()), c)):
        if modelo[campo].isna().any():
            faltantes.append((f"`{campo}`", porcentaje(modelo[campo].isna().mean()),
                              porcentaje(desarrollo[campo].isna().mean()), porcentaje(prediccion[campo].isna().mean())))

    lineas = [
        "# Análisis exploratorio de Millennium", "",
        f"El cruce contiene {entero(len(modelo))} filas de contrato y corte, {entero(modelo.id_contrato.nunique())} contratos "
        f"y {entero(len(semanal))} filas de unidad y semana.", "",
        "## Cobertura y actividad por corte", "",
        *tabla(("Fecha de corte", "Filas", "Etiquetadas", "Mora histórica", "GPS reciente", "GPS anterior",
                "Comparación de km disponible", "7 días con señal", "Km medios", "Km medianos"), por_corte), "",
        "El modelo usa ventanas de domingo a sábado. La disponibilidad de una ventana indica que sus días están "
        "dentro de la cobertura real y en el caché. La columna de señal cuenta cuántas filas tuvieron puntos en los siete "
        "días, sobre las filas con un conteo de días observado. Las medias y medianas usan los km disponibles.", "",
        *hallazgos, "",
        "## Cobertura semanal de origen", "",
        *tabla(("Semana desde lunes", "Unidades", "Días válidos por unidad", "Días válidos con señal", "Km medianos"), por_semana), "",
        "Los kilómetros de las semanas con menos días válidos cubren un periodo más corto. "
        "La cobertura con señal es la suma de días con puntos dividida por la suma de días válidos.", "",
        "## Variables con datos faltantes", "",
        *tabla(("Variable", "Total", "Entrenamiento", "Predicción"), faltantes), "",
        "Un vacío en telemetría indica que la métrica carece de información suficiente para calcularse.", "",
        "## Diferencias descriptivas por estado de mora", "",
        f"Se usan las {entero(len(desarrollo))} filas etiquetadas de entrenamiento para comparar medianas. "
        f"Hay {entero(len(sin_mora))} sin mora y {entero(len(con_mora))} con mora.", "",
        *tabla(("Variable", "Mediana sin mora", "Datos sin mora", "Mediana con mora", "Datos con mora"), diferencias), "",
        "Un contrato puede repetirse en distintos cortes. Estas diferencias describen la muestra de entrenamiento. "
        "La comparación de modelos en validación mide si el GPS agrega poder predictivo fuera de esos cortes.", "",
    ]
    if grafico:
        graficar(cortes)
        lineas.extend(["## Gráfico de cobertura", "", "Las cajas muestran la distribución central sin puntos atípicos.", "",
                       "![Kilómetros y disponibilidad GPS por corte](eda_cobertura.png)", ""])

    destino = SALIDA / "eda_millennium.md"
    destino.write_text("\n".join(lineas), encoding="utf-8")
    print(f"EDA guardado en {destino}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sin-grafico", action="store_true", help="genera solo el reporte Markdown")
    analizar(grafico=not parser.parse_args().sin_grafico)


if __name__ == "__main__":
    main()
