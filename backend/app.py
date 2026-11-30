"""API de consulta de predicciones y alertas de Millennium."""

import csv
import logging
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import date
from math import isclose
from pathlib import Path
from typing import Annotated, Generic, Literal, TypeVar

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from pydantic import AliasChoices, BaseModel, Field, StrictBool, StringConstraints, TypeAdapter

from millennium.rutas import SALIDA


LOG = logging.getLogger(__name__)

IdContrato = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=128)]
Texto = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
Probabilidad = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]
Limite = Annotated[int, Query(ge=1, le=200)]
Desplazamiento = Annotated[int, Query(ge=0)]


class Prediccion(BaseModel, frozen=True):
    id_contrato: IdContrato = Field(validation_alias=AliasChoices("id_contrato", "codigo_cliente"))
    fecha_corte: date
    probabilidad: Probabilidad


class Alerta(Prediccion):
    prioridad: Annotated[int, Field(gt=0, strict=True)]
    motivo: Texto
    variable: str | None = None
    accion: Texto
    requiere_revision_humana: StrictBool


class Salud(BaseModel):
    estado: Literal["ok"]


class ErrorAPI(BaseModel):
    detail: str


class Resumen(BaseModel):
    total_predicciones: int
    total_alertas: int
    fechas_corte: list[date]
    fecha_corte_mas_reciente: date


Fila = TypeVar("Fila", bound=Prediccion)


class Pagina(BaseModel, Generic[Fila]):
    total: int
    limit: int
    offset: int
    items: list[Fila]


@dataclass(frozen=True)
class Instantanea:
    predicciones: tuple[Prediccion, ...]
    alertas: tuple[Alerta, ...]
    fechas_corte: tuple[date, ...]


def cargar_instantanea(salida: Path) -> Instantanea:
    with (salida / "predicciones.csv").open(encoding="utf-8-sig", newline="") as entrada:
        lector = csv.DictReader(entrada, strict=True)
        cabecera = lector.fieldnames or []
        if (len(cabecera) != len(set(cabecera))
                or not {"fecha_corte", "probabilidad"}.issubset(cabecera)
                or len({"id_contrato", "codigo_cliente"}.intersection(cabecera)) != 1):
            raise ValueError("Encabezado inválido de predicciones")
        predicciones = []
        for fila in lector:
            if None in fila or any(valor is None for valor in fila.values()):
                raise ValueError("Fila de predicciones con una cantidad de campos inválida")
            predicciones.append(Prediccion.model_validate(fila))

    por_clave = {(fila.id_contrato, fila.fecha_corte): fila for fila in predicciones}
    if not predicciones or len(por_clave) != len(predicciones):
        raise ValueError("Predicciones vacías o claves duplicadas")

    alertas = TypeAdapter(list[Alerta]).validate_json((salida / "alertas.json").read_bytes())
    claves_alertas = {(fila.id_contrato, fila.fecha_corte) for fila in alertas}
    prioridades = {fila.prioridad for fila in alertas}
    if len(claves_alertas) != len(alertas) or len(prioridades) != len(alertas):
        raise ValueError("Alertas con claves o prioridades duplicadas")
    for alerta in alertas:
        prediccion = por_clave.get((alerta.id_contrato, alerta.fecha_corte))
        if (not alerta.requiere_revision_humana or prediccion is None
                or not isclose(alerta.probabilidad, prediccion.probabilidad, rel_tol=0, abs_tol=5e-10)):
            raise ValueError("Alerta sin predicción coincidente o sin revisión humana")

    return Instantanea(
        predicciones=tuple(sorted(predicciones, key=lambda fila: (-fila.probabilidad, fila.id_contrato, fila.fecha_corte))),
        alertas=tuple(sorted(alertas, key=lambda fila: fila.prioridad)),
        fechas_corte=tuple(sorted({fila.fecha_corte for fila in predicciones})),
    )


def datos_disponibles(request: Request) -> Instantanea:
    datos = request.app.state.instantanea
    if datos is None:
        raise HTTPException(503, detail="Genera los archivos de predicciones y alertas válidos y reinicia la API.")
    return datos


def filtrar(filas: tuple[Fila, ...], fecha_corte: date | None, id_contrato: str | None) -> list[Fila]:
    return [fila for fila in filas if (fecha_corte is None or fila.fecha_corte == fecha_corte)
            and (id_contrato is None or fila.id_contrato == id_contrato)]


Datos = Annotated[Instantanea, Depends(datos_disponibles)]


def create_app(salida: Path = SALIDA) -> FastAPI:
    @asynccontextmanager
    async def lifespan(aplicacion: FastAPI):
        try:
            aplicacion.state.instantanea = cargar_instantanea(salida)
        except (OSError, ValueError, csv.Error) as error:
            aplicacion.state.instantanea = None
            LOG.warning("Carga de datos de Millennium interrumpida (%s).", type(error).__name__)
        yield

    api = FastAPI(
        title="Millennium · Predicciones de mora",
        version="1.0.0",
        lifespan=lifespan,
        responses={503: {"model": ErrorAPI, "description": "Archivos de predicciones o alertas no disponibles o inválidos"}},
    )
    api.state.instantanea = None

    @api.get("/salud", summary="Comprueba la disponibilidad de los datos")
    def salud(_: Datos) -> Salud:
        return Salud(estado="ok")

    @api.get("/api/v1/resumen", summary="Consulta los totales y cortes disponibles")
    def resumen(datos: Datos) -> Resumen:
        return Resumen(
            total_predicciones=len(datos.predicciones),
            total_alertas=len(datos.alertas),
            fechas_corte=list(datos.fechas_corte),
            fecha_corte_mas_reciente=datos.fechas_corte[-1],
        )

    @api.get("/api/v1/predicciones", summary="Lista las predicciones por riesgo descendente")
    def predicciones(
        datos: Datos,
        fecha_corte: date | None = None,
        id_contrato: IdContrato | None = None,
        probabilidad_min: Annotated[float | None, Query(ge=0, le=1)] = None,
        limit: Limite = 50,
        offset: Desplazamiento = 0,
    ) -> Pagina[Prediccion]:
        filas = filtrar(datos.predicciones, fecha_corte, id_contrato)
        if probabilidad_min is not None:
            filas = [fila for fila in filas if fila.probabilidad >= probabilidad_min]
        return Pagina[Prediccion](total=len(filas), limit=limit, offset=offset, items=filas[offset:offset + limit])

    @api.get(
        "/api/v1/predicciones/{id_contrato}",
        summary="Consulta un contrato y su corte",
        responses={404: {"model": ErrorAPI, "description": "Predicción no encontrada"}},
    )
    def prediccion(datos: Datos, id_contrato: IdContrato, fecha_corte: date | None = None) -> Prediccion:
        filas = filtrar(datos.predicciones, fecha_corte, id_contrato)
        if not filas:
            raise HTTPException(404, detail="Predicción no encontrada para el contrato y corte solicitados.")
        return max(filas, key=lambda fila: fila.fecha_corte)

    @api.get("/api/v1/alertas", summary="Lista las alertas para revisión humana")
    def alertas(
        datos: Datos,
        fecha_corte: date | None = None,
        id_contrato: IdContrato | None = None,
        limit: Limite = 50,
        offset: Desplazamiento = 0,
    ) -> Pagina[Alerta]:
        filas = filtrar(datos.alertas, fecha_corte, id_contrato)
        return Pagina[Alerta](total=len(filas), limit=limit, offset=offset, items=filas[offset:offset + limit])

    return api


app = create_app()
