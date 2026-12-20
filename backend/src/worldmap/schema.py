"""Project document schema: the single source of truth for the map data model.

Every field is required (nullable where it is optional) so that the TypeScript
types generated from OpenAPI match the documents exactly, with no
"optional vs default" ambiguity. JSON uses camelCase; Python uses snake_case.

Cross-reference checks (ids that must exist, submap consistency, ...) live in
`integrity.py`, because they need the whole document and must report the path
of the offending field.
"""

from __future__ import annotations

from typing import Annotated, Literal, Self

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, model_validator
from pydantic.alias_generators import to_camel

# Bump together with a step in migrate.py that upgrades stored documents.
SCHEMA_VERSION = 8


class Model(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        alias_generator=to_camel,
        validate_by_name=True,
        validate_by_alias=True,
        serialize_by_alias=True,
        allow_inf_nan=False,
    )


Id = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,64}$")]
Color = Annotated[str, StringConstraints(pattern=r"^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$")]
UnitInterval = Annotated[float, Field(ge=0, le=1)]
NonNegative = Annotated[float, Field(ge=0)]
Positive = Annotated[float, Field(gt=0)]
Name = Annotated[str, StringConstraints(max_length=200)]
Lore = Annotated[str, StringConstraints(max_length=200_000)]
Caption = Annotated[str, StringConstraints(max_length=4000)]
# SVG path data only: commands, numbers, separators. Rendered as an attribute.
PathData = Annotated[
    str,
    StringConstraints(max_length=500_000, pattern=r"^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]*$"),
]
# An emblem color is either fixed or "tint", i.e. the world's accent color.
ColorRef = Literal["tint"] | Color
# A whole SVG file (up to 1 MiB) as a base64 data URL. Only ever drawn as an image: a browser runs no script
# and loads nothing from the network for an SVG drawn that way. Adding it needed no migration.
SvgDataUrl = Annotated[
    str,
    StringConstraints(max_length=1_400_000, pattern=r"^data:image/svg\+xml;base64,[A-Za-z0-9+/]*={0,2}$"),
]


class Point(Model):
    x: float
    y: float


class Zoomable(Model):
    """Semantic zoom: the item is shown only while minZoom <= zoom <= maxZoom."""

    min_zoom: Positive | None
    max_zoom: Positive | None

    @model_validator(mode="after")
    def _zoom_range_ordered(self) -> Self:
        if self.min_zoom is not None and self.max_zoom is not None and self.min_zoom > self.max_zoom:
            raise ValueError("minZoom must not exceed maxZoom")
        return self


# --- Paint -----------------------------------------------------------------


class GradientStop(Model):
    offset: UnitInterval
    color: Color


class SolidFill(Model):
    type: Literal["solid"]
    color: Color


class LinearGradient(Model):
    type: Literal["linear"]
    angle: float  # degrees, 0 = left to right
    stops: Annotated[list[GradientStop], Field(min_length=2, max_length=16)]


class RadialGradient(Model):
    type: Literal["radial"]
    cx: UnitInterval  # highlight position, relative to the shape's bounding box
    cy: UnitInterval
    stops: Annotated[list[GradientStop], Field(min_length=2, max_length=16)]


# Adding a preset needs no migration: every stored document stays valid.
TexturePreset = Literal["noise", "fingerprint", "stars", "parchment", "sea", "waves", "hatch", "stipple"]


class TextureFill(Model):
    type: Literal["texture"]
    preset: TexturePreset
    base: Color
    ink: Color
    scale: Annotated[float, Field(gt=0, le=100)]
    seed: Annotated[int, Field(ge=0, le=1_000_000)]
    opacity: UnitInterval


Fill = Annotated[SolidFill | LinearGradient | RadialGradient | TextureFill, Field(discriminator="type")]
Paint = Annotated[SolidFill | LinearGradient, Field(discriminator="type")]


class Stroke(Model):
    paint: Paint
    width: NonNegative
    dash: Annotated[list[Positive], Field(max_length=8)] | None
    opacity: UnitInterval


class Glow(Model):
    color: Color
    radius: NonNegative  # 0 = no glow
    opacity: UnitInterval


class Outline(Model):
    color: Color
    width: NonNegative  # 0 = no outline


# --- Looks and styles ------------------------------------------------------
# In a look every field may be null, meaning "inherit". The project defaults
# must be complete (checked in integrity.py).


class WorldLook(Model):
    fill: Fill | None
    border: Stroke | None
    glow: Glow | None
    accent: Color | None  # emblem tint
    pulse: Annotated[float, Field(ge=0, le=60)] | None  # seconds per breath of the glow, in Explore mode; 0 = still


Marker = Literal["none", "arrow", "diamond", "dot", "star"]
# A marker color is either fixed or "line", i.e. the line's color at that end.
MarkerColor = Literal["line"] | Color


def _not_all_zero(dash: list[float]) -> list[float]:
    if dash and not any(dash):
        raise ValueError("at least one dash length must be above 0")
    return dash


# Links are drawn with round caps, so a 0 length is a dot: [0, 6] = a dotted line.
LinkDash = Annotated[list[NonNegative], Field(max_length=8), AfterValidator(_not_all_zero)]


class LinkLook(Model):
    color: Color | None
    end_color: Color | None  # different from color = gradient along the link
    width: Positive | None
    end_width: Positive | None  # different from width = tapered link
    dash: LinkDash | None  # [] = solid line
    glow: Glow | None
    outline: Outline | None  # a dark edge around the line and its markers; width 0 = none
    start_marker: Marker | None
    end_marker: Marker | None
    marker_color: MarkerColor | None
    wobble: UnitInterval | None  # 0 = smooth, >0 = organic displacement (roots)
    meander: UnitInterval | None  # 0 = the course as drawn, >0 = a river's bends about it
    opacity: UnitInterval | None
    flow: Annotated[float, Field(ge=0, le=1000)] | None  # map units a second a one-way link flows at, in Explore mode; 0 = still


FontFamily = Literal["Cinzel", "Cormorant Garamond", "IM Fell English"]
FontWeight = Literal[400, 500, 600, 700]


class TextLook(Model):
    font_family: FontFamily | None
    font_size: Positive | None
    font_weight: FontWeight | None
    italic: bool | None
    letter_spacing: float | None  # em
    uppercase: bool | None
    color: Color | None
    outline: Outline | None


class WorldStyle(Model):
    id: Id
    name: Name
    look: WorldLook


class LinkStyle(Model):
    id: Id
    name: Name
    look: LinkLook


class TextStyle(Model):
    id: Id
    name: Name
    look: TextLook


# The first style of each kind is its default: an element with no style uses it (a world in a group, the
# group's style first). The project defaults are never used as they are: they fill in what a style leaves null.
class StyleLibrary(Model):
    world: Annotated[list[WorldStyle], Field(min_length=1)]
    link: Annotated[list[LinkStyle], Field(min_length=1)]
    text: Annotated[list[TextStyle], Field(min_length=1)]


class Defaults(Model):
    world: WorldLook
    link: LinkLook
    text: TextLook


# --- Geometry --------------------------------------------------------------


class PathNode(Model):
    """A bezier anchor. Handles are offsets from the anchor; null = sharp corner."""

    x: float
    y: float
    handle_in: Point | None
    handle_out: Point | None


class PointPlacement(Model):
    type: Literal["point"]
    x: float
    y: float
    rotation: float  # degrees


class PathPlacement(Model):
    type: Literal["path"]
    nodes: Annotated[list[PathNode], Field(min_length=2, max_length=256)]
    offset: UnitInterval  # where the text starts along the path
    dy: float  # distance from the path, positive = below


class LinkPlacement(Model):
    """Text that follows a link's path, e.g. a river name."""

    type: Literal["link"]
    link_id: Id
    offset: UnitInterval
    dy: float


Placement = Annotated[PointPlacement | PathPlacement | LinkPlacement, Field(discriminator="type")]


# --- Elements --------------------------------------------------------------


class ElementBase(Zoomable):
    id: Id
    layer_id: Id


class WorldLabel(Model):
    visible: bool
    variant: Literal["plain", "banner"]
    dx: float  # offset of the label from the world center
    dy: float
    text_style_id: Id | None


class Box(Model):
    x: float
    y: float
    w: Positive
    h: Positive


class EmblemPart(Model):
    """One shape of an emblem, in unit-circle coordinates (-1..1)."""

    id: Id
    source: Literal["icon", "drawn"]
    icon: Annotated[str, StringConstraints(max_length=128)] | None  # e.g. "game-icons:oak", for credits
    d: PathData
    box: Box  # coordinate box of `d`
    x: float  # where the box center goes
    y: float
    size: Positive  # length of the box's longer side, in unit-circle coordinates
    rotation: float  # degrees
    fill: ColorRef | None
    stroke: ColorRef | None
    stroke_width: NonNegative


class Emblem(Model):
    parts: Annotated[list[EmblemPart], Field(max_length=64)]


class World(ElementBase):
    kind: Literal["world"]
    name: Name
    center: Point
    radius: Positive
    style_id: Id | None
    overrides: WorldLook
    emblem: Emblem | None
    label: WorldLabel
    lore: Lore
    group_id: Id | None
    submap_id: Id | None


class WorldRef(Model):
    map_id: Id
    world_id: Id


class Link(ElementBase):
    kind: Literal["link"]
    name: Name
    source: WorldRef
    target: WorldRef
    direction: Literal["forward", "both"]
    source_handle: Point | None  # tangent at the source end, as an offset
    target_handle: Point | None
    via: Annotated[list[PathNode], Field(max_length=256)]
    style_id: Id | None
    overrides: LinkLook
    lore: Lore
    costs: dict[Id, NonNegative]  # metric id -> cost; missing = metric default
    requires: list[Id]  # requirement ids, all needed to travel the link


class Halo(Model):
    color: Color
    padding: NonNegative
    blur: NonNegative
    opacity: UnitInterval


class GroupLabel(Model):
    visible: bool
    text_style_id: Id | None
    placement: Placement


class Group(ElementBase):
    kind: Literal["group"]
    name: Name
    world_style_id: Id | None  # inherited by member worlds
    halo: Halo | None
    label: GroupLabel
    lore: Lore
    submap_id: Id | None


class Region(ElementBase):
    kind: Literal["region"]
    name: Name
    nodes: Annotated[list[PathNode], Field(min_length=3, max_length=1024)]  # closed path
    fill: Fill
    stroke: Stroke | None
    lore: Lore


class Ticks(Model):
    count: Annotated[int, Field(ge=1, le=720)]
    length: float  # negative = inward
    width: Positive


class RingMotif(Model):
    """The ring alone: its lines and ticks."""

    type: Literal["ring"]


class SunMotif(Model):
    """A disc filling the ring, with rays out from it along the arc: a half arc makes a rising sun."""

    type: Literal["sun"]
    rays: Annotated[int, Field(ge=3, le=96)]
    length: Positive  # how far the longest rays reach past the ring
    style: Literal["straight", "flame", "mixed"]  # straight: long and short in turn; mixed: straight and flame in turn
    fill: Fill  # the disc and the rays


class RadiantMotif(Model):
    """The ring with the sun's rays out from it along the arc, and no disc inside."""

    type: Literal["radiant"]
    rays: Annotated[int, Field(ge=3, le=96)]
    length: Positive  # how far the longest rays reach past the ring
    style: Literal["straight", "flame", "mixed"]  # as the sun's
    fill: Fill  # the rays


class StarMotif(Model):
    """A star with its tips on the ring, each point lit on one side and shaded on the other."""

    type: Literal["star"]
    points: Annotated[int, Field(ge=3, le=32)]
    inner: Annotated[float, Field(gt=0, lt=1)]  # radius of the notches over the radius: small is spiky
    shade: UnitInterval  # how dark the shaded side of each point is; 0 = flat
    rotation: float  # degrees, clockwise
    fill: Fill


class MoonMotif(Model):
    """A crescent within the ring's circle."""

    type: Literal["moon"]
    phase: Annotated[float, Field(gt=0, le=1)]  # how much of the disc's width is lit: 1 = full
    rotation: float  # degrees clockwise from 12 o'clock to the way the lit side faces
    fill: Fill


class OrbitMotif(Model):
    """Spheres spaced along the ring's arc, like planets on an orbit."""

    type: Literal["orbit"]
    beads: Annotated[int, Field(ge=1, le=96)]
    size: Positive  # radius of each sphere
    fill: Fill


class AsteroidsMotif(Model):
    """Rocks along the ring's arc at random gaps, some overlapping, some straying off it: an asteroid belt."""

    type: Literal["asteroids"]
    rocks: Annotated[int, Field(ge=1, le=400)]
    size: Positive  # radius of the largest rock
    spread: NonNegative  # how far rocks stray either side of the ring
    seed: Annotated[int, Field(ge=0, le=1_000_000)]
    fill: Fill


Motif = Annotated[
    RingMotif | SunMotif | RadiantMotif | StarMotif | MoonMotif | OrbitMotif | AsteroidsMotif, Field(discriminator="type")
]


class Ornament(ElementBase):
    """A figure drawn about a center. The line outlines it; ring, sun, radiant ring, orbit and asteroids follow the arc and take
    the double line and the ticks, while star and moon are whole figures and ignore all three."""

    kind: Literal["ornament"]
    center: Point
    radius: Positive
    start_angle: float  # degrees, clockwise from 12 o'clock
    end_angle: float
    stroke: Stroke
    double_gap: NonNegative  # 0 = single line
    glow: Glow | None
    ticks: Ticks | None
    motif: Motif
    spin: Annotated[float, Field(ge=-360, le=360)]  # degrees a second it turns, in Explore mode; < 0 = counter-clockwise

    @model_validator(mode="after")
    def _arc_span(self) -> Self:
        span = self.end_angle - self.start_angle
        if not 0 < span <= 360:
            raise ValueError("endAngle - startAngle must be in (0, 360]")
        return self


class MapImage(ElementBase):
    """An imported SVG drawn in a box on the map."""

    kind: Literal["image"]
    href: SvgDataUrl
    center: Point
    width: Positive
    height: Positive
    rotation: float  # degrees, clockwise, about the center
    opacity: UnitInterval


class TextLabel(ElementBase):
    kind: Literal["text"]
    text: Annotated[str, StringConstraints(min_length=1, max_length=2000)]
    style_id: Id | None
    overrides: TextLook
    placement: Placement


Element = Annotated[World | Link | Group | Region | Ornament | MapImage | TextLabel, Field(discriminator="kind")]


# --- Maps and project ------------------------------------------------------


class Layer(Zoomable):
    id: Id
    name: Name
    visible: bool
    locked: bool


class Frame(Model):
    """The circle of a submap that stands for the border of the world or group opening it."""

    # the submap is that element's inside: drawn within it when zoomed in, left through doors on this circle

    center: Point
    radius: Positive


class MapParent(Model):
    map_id: Id
    element_id: Id  # the world or group that opens this map
    frame: Frame


class MapDoc(Model):
    id: Id
    name: Name
    parent: MapParent | None
    background: Fill
    layers: Annotated[list[Layer], Field(min_length=1)]
    elements: list[Element]


class Metric(Model):
    id: Id
    name: Name
    unit: Annotated[str, StringConstraints(max_length=32)]
    default: NonNegative  # used when a link leaves the cost blank


class Requirement(Model):
    id: Id
    name: Name


class View(Model):
    """A framing of one map, kept to come back to; in their order, the views are the project's tour. Whatever the
    screen's shape, it shows the circle of `span` about `center` whole."""

    id: Id
    name: Name
    map_id: Id
    center: Point
    span: Positive  # radius, in the map's units, of what has to be in view
    caption: Caption  # Markdown, shown with the view in the tour


class ProjectDoc(Model):
    schema_version: Literal[8]
    name: Annotated[str, StringConstraints(min_length=1, max_length=200)]
    root_map_id: Id
    maps: Annotated[list[MapDoc], Field(min_length=1)]
    styles: StyleLibrary
    defaults: Defaults
    metrics: list[Metric]
    requirements: list[Requirement]
    views: Annotated[list[View], Field(max_length=500)]
