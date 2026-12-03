"""Prueba mínima de fase 0: el entorno .venv tiene las librerías de ml/."""


def test_librerias_disponibles():
    import folium  # noqa: F401
    import numpy  # noqa: F401
    import pandas  # noqa: F401
    import pulp  # noqa: F401
    import sklearn  # noqa: F401

    assert pulp.LpProblem("prueba", pulp.LpMinimize) is not None
