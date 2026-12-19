"""Pydantic helpers: every model carries field descriptions and one `examples` entry."""
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


def F(description: str, **kw) -> Any:
    """Required field with description."""
    return Field(description=description, **kw)


def O(description: str, default: Any = None, **kw) -> Any:  # noqa: E743
    """Optional field with description and default."""
    if "default_factory" in kw:
        return Field(description=description, **kw)
    return Field(default, description=description, **kw)


class Schema(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)


def ex(example: dict) -> ConfigDict:
    return ConfigDict(from_attributes=True, populate_by_name=True, json_schema_extra={"examples": [example]})


def example_of(model: type[BaseModel]) -> Any:
    return (model.model_config.get("json_schema_extra") or {}).get("examples", [None])[0]


_pages: dict[type, type] = {}


def Page(model: type[BaseModel]) -> type[BaseModel]:
    """Cursor page {items, next_cursor} for `model`, with an auto-built example."""
    if model not in _pages:
        ns = {
            "__annotations__": {"items": list[model], "next_cursor": str | None},
            "items": F("Items of this page, in the list's documented sort order."),
            "next_cursor": O("Opaque cursor for the next page; null on the last page."),
            "model_config": ex({"items": [example_of(model)], "next_cursor": None}),
            "__module__": model.__module__,
        }
        _pages[model] = type(f"{model.__name__}Page", (Schema,), ns)
    return _pages[model]
