"""Fixture responses for routes not built yet. Marked in OpenAPI (x-mock) and via the X-Mock header."""
from fastapi import Response

from app.core.schema import example_of

MOCK = {"openapi_extra": {"x-mock": True}}


def mock(response: Response, model, **override):
    response.headers["X-Mock"] = "true"
    data = example_of(model)
    if isinstance(data, dict) and override:
        data = {**data, **override}
    return model.model_validate(data)
