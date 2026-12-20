"""The document a new project starts from."""

from __future__ import annotations

from .schema import (
    SCHEMA_VERSION,
    Defaults,
    GradientStop,
    Glow,
    Layer,
    LinkLook,
    LinkStyle,
    MapDoc,
    Metric,
    Outline,
    ProjectDoc,
    RadialGradient,
    SolidFill,
    Stroke,
    StyleLibrary,
    TextLook,
    TextStyle,
    WorldLook,
    WorldStyle,
)

DEFAULT_LAYERS = ("Background", "Regions", "Links", "Worlds", "Labels")
ROOT_MAP_ID = "root"


def default_layers(map_id: str) -> list[Layer]:
    return [
        Layer(id=f"{map_id}-{name.lower()}", name=name, visible=True, locked=False, min_zoom=None, max_zoom=None)
        for name in DEFAULT_LAYERS
    ]


def _sphere(light: str, dark: str) -> RadialGradient:
    return RadialGradient(
        type="radial",
        cx=0.35,
        cy=0.3,
        stops=[GradientStop(offset=0, color=light), GradientStop(offset=1, color=dark)],
    )


def _world_look(light: str, dark: str, accent: str, glow: Glow | None = None) -> WorldLook:
    return WorldLook(fill=_sphere(light, dark), border=None, glow=glow, accent=accent, pulse=None)


def _empty_link_look() -> dict[str, None]:
    return {name: None for name in LinkLook.model_fields}


def _empty_text_look() -> dict[str, None]:
    return {name: None for name in TextLook.model_fields}


def new_project_doc(name: str) -> ProjectDoc:
    root = MapDoc(
        id=ROOT_MAP_ID,
        name=name,
        parent=None,
        background=RadialGradient(
            type="radial",
            cx=0.5,
            cy=0.45,
            stops=[GradientStop(offset=0, color="#2b3b39"), GradientStop(offset=1, color="#121a1b")],
        ),
        layers=default_layers(ROOT_MAP_ID),
        elements=[],
    )
    styles = StyleLibrary(
        world=[
            WorldStyle(id="ws-core", name="Core", look=_world_look("#7f9fb8", "#36506a", "#e4eef6")),
            WorldStyle(id="ws-verdant", name="Verdant", look=_world_look("#b9e3a0", "#5f9a55", "#eaf7df")),
            WorldStyle(
                id="ws-gilded",
                name="Gilded",
                look=_world_look("#f5d77a", "#c08a2a", "#fff4cf", Glow(color="#f2c45a", radius=8, opacity=0.5)),
            ),
            WorldStyle(id="ws-infernal", name="Infernal", look=_world_look("#c4453f", "#6a1518", "#f1c2b8")),
            WorldStyle(id="ws-pale", name="Pale", look=_world_look("#f1efe8", "#9d9b94", "#ffffff")),
            WorldStyle(id="ws-umbral", name="Umbral", look=_world_look("#8f7fa3", "#2e2440", "#d9cdea")),
        ],
        link=[
            LinkStyle(
                id="ls-path",
                name="Path",
                look=LinkLook.model_validate(_empty_link_look() | {"dash": [0, 6], "end_marker": "star"}),
            ),
            LinkStyle(
                id="ls-river",
                name="River",
                look=LinkLook.model_validate(
                    _empty_link_look()
                    | {
                        "color": "#f3d27a",
                        "end_color": "#b8862b",
                        "width": 5,
                        "end_width": 5,
                        "dash": [],
                        "glow": {"color": "#f2c45a", "radius": 6, "opacity": 0.6},
                        "end_marker": "none",
                        "meander": 0.6,
                    }
                ),
            ),
            LinkStyle(
                id="ls-root",
                name="Root",
                look=LinkLook.model_validate(
                    _empty_link_look()
                    | {
                        "color": "#0d0a14",
                        "end_color": "#1a1426",
                        "width": 9,
                        "end_width": 1.5,
                        "dash": [],
                        "end_marker": "none",
                        "wobble": 0.5,
                        "opacity": 1,
                    }
                ),
            ),
        ],
        text=[
            # the first style is the default; this one leaves every field to the project defaults
            TextStyle(id="ts-name", name="Name", look=TextLook.model_validate(_empty_text_look())),
            TextStyle(
                id="ts-title",
                name="Title",
                look=TextLook.model_validate(_empty_text_look() | {"font_size": 28, "letter_spacing": 0.18}),
            ),
            TextStyle(
                id="ts-label",
                name="Label",
                look=TextLook.model_validate(
                    _empty_text_look() | {"font_family": "Cormorant Garamond", "font_size": 14, "uppercase": False}
                ),
            ),
        ],
    )
    defaults = Defaults(
        world=WorldLook(
            fill=_sphere("#7f9fb8", "#36506a"),
            border=Stroke(paint=SolidFill(type="solid", color="#d6e2ea"), width=1.5, dash=None, opacity=0.8),
            glow=Glow(color="#9fc3e0", radius=0, opacity=0),
            accent="#e4eef6",
            pulse=0,
        ),
        # pale sage dots ending in near-white stars, both edged in near-black so they read on any background
        link=LinkLook(
            color="#c9cfb6",
            end_color="#c9cfb6",
            width=2,
            end_width=2,
            dash=[0, 6],
            glow=Glow(color="#ffffff", radius=0, opacity=0),
            outline=Outline(color="#0b0f10", width=1),
            start_marker="none",
            end_marker="star",
            marker_color="#eef1ea",
            wobble=0,
            meander=0,
            opacity=1,
            flow=0,
        ),
        text=TextLook(
            font_family="Cinzel",
            font_size=16,
            font_weight=500,
            italic=False,
            letter_spacing=0.12,
            uppercase=True,
            color="#ece3cb",
            outline=Outline(color="#10181a", width=3),
        ),
    )
    return ProjectDoc(
        schema_version=SCHEMA_VERSION,
        name=name,
        root_map_id=ROOT_MAP_ID,
        maps=[root],
        styles=styles,
        defaults=defaults,
        metrics=[Metric(id="m-days", name="Travel time", unit="days", default=1)],
        requirements=[],
        views=[],
    )
