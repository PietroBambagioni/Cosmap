"""Generated projects: a demo cosmos (invented content) and a large one for performance checks.

    uv run worldmap-demo            # add the demo project to the database
    uv run worldmap-demo --perf     # add the 1000-world performance project
    uv run worldmap-demo --json     # print the document instead
"""

from __future__ import annotations

import argparse
import asyncio
import math
import os
import random
from pathlib import Path
from typing import Any

from pydantic.alias_generators import to_camel

from .defaults import default_layers, new_project_doc
from .schema import LinkLook, ProjectDoc, TextLook, WorldLook

Json = dict[str, Any]

STAR = "M50 0L61.8 38.2L100 38.2L69.1 61.8L80.9 100L50 76.4L19.1 100L30.9 61.8L0 38.2L38.2 38.2Z"
CRESCENT = "M62 2A50 50 0 1 0 62 98A40 40 0 1 1 62 2Z"
SUN = "M50 0L56 30L76 10L68 38L98 34L72 50L98 66L68 62L76 90L56 70L50 100L44 70L24 90L32 62L2 66L28 50L2 34L32 38L24 10L44 30Z"


def _empty(model: type) -> Json:
    return {to_camel(name): None for name in model.model_fields}


def world(
    id: str,
    layer: str,
    x: float,
    y: float,
    name: str,
    *,
    radius: float = 30,
    style: str | None = None,
    group: str | None = None,
    submap: str | None = None,
    lore: str = "",
    emblem: list[Json] | None = None,
    banner: bool = False,
    min_zoom: float | None = None,
) -> Json:
    return {
        "kind": "world",
        "id": id,
        "layerId": layer,
        "minZoom": min_zoom,
        "maxZoom": None,
        "name": name,
        "center": {"x": round(x, 1), "y": round(y, 1)},
        "radius": radius,
        "styleId": style,
        "overrides": _empty(WorldLook),
        "emblem": {"parts": emblem} if emblem else None,
        "label": {"visible": True, "variant": "banner" if banner else "plain", "dx": 0, "dy": radius + 18, "textStyleId": None},
        "lore": lore,
        "groupId": group,
        "submapId": submap,
    }


def link(
    id: str,
    layer: str,
    source: tuple[str, str],
    target: tuple[str, str],
    *,
    style: str | None,
    name: str = "",
    direction: str = "both",
    via: list[tuple[float, float]] = (),  # type: ignore[assignment]
    costs: dict[str, float] | None = None,
    requires: list[str] | None = None,
    lore: str = "",
) -> Json:
    return {
        "kind": "link",
        "id": id,
        "layerId": layer,
        "minZoom": None,
        "maxZoom": None,
        "name": name,
        "source": {"mapId": source[0], "worldId": source[1]},
        "target": {"mapId": target[0], "worldId": target[1]},
        "direction": direction,
        "sourceHandle": None,
        "targetHandle": None,
        "via": [{"x": round(x, 1), "y": round(y, 1), "handleIn": None, "handleOut": None} for x, y in via],
        "styleId": style,
        "overrides": _empty(LinkLook),
        "lore": lore,
        "costs": costs or {},
        "requires": requires or [],
    }


def emblem_part(id: str, d: str, *, size: float, x: float = 0, y: float = 0, fill: str = "tint") -> Json:
    return {
        "id": id,
        "source": "drawn",
        "icon": None,
        "d": d,
        "box": {"x": 0, "y": 0, "w": 100, "h": 100},
        "x": x,
        "y": y,
        "size": size,
        "rotation": 0,
        "fill": fill,
        "stroke": None,
        "strokeWidth": 0,
    }


def _smooth_closed(points: list[tuple[float, float]]) -> list[Json]:
    """Nodes of a smooth closed path through `points` (Catmull-Rom style handles)."""
    n = len(points)
    nodes = []
    for i, (x, y) in enumerate(points):
        px, py = points[(i - 1) % n]
        nx, ny = points[(i + 1) % n]
        hx, hy = (nx - px) / 6, (ny - py) / 6
        nodes.append({"x": round(x, 1), "y": round(y, 1), "handleIn": {"x": round(-hx, 1), "y": round(-hy, 1)}, "handleOut": {"x": round(hx, 1), "y": round(hy, 1)}})
    return nodes


def _blob(cx: float, cy: float, r: float, rng: random.Random, points: int = 10, wobble: float = 0.18) -> list[Json]:
    pts = []
    for i in range(points):
        a = 2 * math.pi * i / points
        k = 1 + rng.uniform(-wobble, wobble)
        pts.append((cx + r * k * math.cos(a), cy + r * k * math.sin(a)))
    return _smooth_closed(pts)


SYLLABLES = ["ar", "bel", "cor", "dra", "el", "fen", "gal", "hy", "is", "jor", "kal", "lun", "mor", "nae", "or", "pel", "qua", "ryn", "sol", "tir", "ul", "vas", "wen", "yth", "zar"]


def _name(rng: random.Random, used: set[str]) -> str:
    while True:
        name = "".join(rng.choice(SYLLABLES) for _ in range(rng.choice((2, 2, 3)))).capitalize()
        if name not in used:
            used.add(name)
            return name


CLUSTERS = [
    # (id, name, style, halo color, angle)
    ("gilded", "The Gilded Courts", "ws-gilded", "#f2c45a", -90),
    ("ember", "The Ember Reaches", "ws-infernal", "#e0603c", -18),
    ("umbral", "The Umbral Deep", "ws-umbral", "#8f7fa3", 54),
    ("pale", "The Pale Shore", "ws-pale", "#e8e4d8", 126),
    ("verdant", "The Verdant Choir", "ws-verdant", "#9fd08a", 198),
]


def demo_project_doc(seed: int = 11) -> ProjectDoc:
    """About 60 worlds in 5 groups and 2 submaps, with rivers, roots, regions, rings and text on paths."""
    rng = random.Random(seed)
    used: set[str] = set()
    data = new_project_doc("The Woven Cosmos").model_dump(mode="json", by_alias=True)
    root = data["maps"][0]
    bg, regions_l, links_l, worlds_l, labels_l = (l["id"] for l in root["layers"])
    data["metrics"].append({"id": "m-danger", "name": "Danger", "unit": "pts", "default": 0})
    data["requirements"] = [{"id": "req-ember", "name": "Ember Key"}, {"id": "req-ash", "name": "Rite of Ash"}]
    # in Explore mode the rivers flow out of the Axis, the gilded worlds' glow breathes and the Axis's ring turns
    next(s for s in data["styles"]["link"] if s["id"] == "ls-river")["look"]["flow"] = 40
    next(s for s in data["styles"]["world"] if s["id"] == "ws-gilded")["look"]["pulse"] = 4
    els: list[Json] = root["elements"]

    els.append(
        {
            "kind": "region", "id": "astral-sea", "layerId": regions_l, "minZoom": None, "maxZoom": None, "name": "The Astral Sea",
            "nodes": _blob(0, 0, 1180, rng, points=14, wobble=0.06),
            "fill": {"type": "texture", "preset": "fingerprint", "base": "#16201f", "ink": "#33463f", "scale": 1.4, "seed": 5, "opacity": 0.9},
            "stroke": {"paint": {"type": "solid", "color": "#4d6158"}, "width": 2, "dash": None, "opacity": 0.8},
            "lore": "An endless sea of thought, whorled like a giant's fingertip. Ships of dream sail it.",
        }
    )
    for ring_id, radius, gap, ticks, glow, spin in (("axis-ring", 150, 10, 72, True, 3), ("world-ring", 1260, 0, 180, False, 0)):
        els.append(
            {
                "kind": "ornament", "id": ring_id, "layerId": bg, "minZoom": None, "maxZoom": None, "center": {"x": 0, "y": 0}, "radius": radius,
                "startAngle": 0, "endAngle": 360, "doubleGap": gap,
                "stroke": {"paint": {"type": "linear", "angle": 45, "stops": [{"offset": 0, "color": "#f3d27a"}, {"offset": 1, "color": "#a8752a"}]}, "width": 3, "dash": None, "opacity": 1},
                "glow": {"color": "#f2c45a", "radius": 6, "opacity": 0.4} if glow else None,
                "ticks": {"count": ticks, "length": 12 if glow else -14, "width": 1.5},
                "motif": {"type": "ring"},
                "spin": spin,
            }
        )

    els.append(
        world(
            "axis", worlds_l, 0, 0, "The Axis", radius=60, style="ws-core", submap="axis-inner", banner=True,
            emblem=[emblem_part("axis-sun", SUN, size=1.5)],
            lore="# The Axis\n\nThe still point every river flows from. Its gates open **inward**: enter it to see the six halls.",
        )
    )
    hubs: dict[str, str] = {}
    for gid, gname, style, halo, angle in CLUSTERS:
        a = math.radians(angle)
        cx, cy = 640 * math.cos(a), 640 * math.sin(a)
        hub = f"{gid}-hub"
        hubs[gid] = hub
        hub_name = _name(rng, used)
        els.append(
            world(
                hub, worlds_l, cx, cy, hub_name, radius=42, style=style, group=gid, banner=True,
                submap="deep-below" if gid == "umbral" else None,
                emblem=[emblem_part(f"{hub}-mark", CRESCENT if gid in ("umbral", "pale") else STAR, size=1.1)],
                lore=f"# {hub_name}\n\nThe heart of *{gname}*. Travellers say its {rng.choice(['bells', 'fires', 'gardens', 'mirrors', 'tides'])} can be heard from the Axis.",
            )
        )
        members = 8
        for i in range(members):
            ma = a + 2 * math.pi * i / members + rng.uniform(-0.08, 0.08)
            dist = 165 + rng.uniform(-10, 15)
            wid = f"{gid}-{i}"
            els.append(
                world(
                    wid, worlds_l, cx + dist * math.cos(ma), cy + dist * math.sin(ma), _name(rng, used), radius=rng.choice((22, 24, 26, 28)),
                    style=style if i % 4 else None, group=gid, min_zoom=0.35 if i % 3 == 2 else None,
                    lore=rng.choice(["", "", "A quiet place.", "Home of the *Weavers*.", "Nobody returns the same."]),
                )
            )
            els.append(
                link(
                    f"{gid}-p{i}", links_l, ("root", hub), ("root", wid), style="ls-path", direction="forward" if i % 2 else "both",
                    costs={"m-days": rng.choice((1, 2, 3)), "m-danger": rng.choice((0, 0, 1, 3))},
                )
            )
        els.append(
            {
                "kind": "group", "id": gid, "layerId": regions_l, "minZoom": None, "maxZoom": None, "name": gname, "worldStyleId": style,
                "halo": {"color": halo, "padding": 16, "blur": 14, "opacity": 0.22},
                "label": {"visible": True, "textStyleId": "ts-title", "placement": {"type": "point", "x": round(cx, 1), "y": round(cy - 230, 1), "rotation": 0}},
                "lore": f"{gname}: one of the five great shoals of the Woven Cosmos.", "submapId": None,
            }
        )
        # a river from the Axis, bowed sideways, smooth through its bend
        mid = (cx / 2 + 120 * math.cos(a + math.pi / 2), cy / 2 + 120 * math.sin(a + math.pi / 2))
        river = link(
            f"river-{gid}", links_l, ("root", "axis"), ("root", hub), style="ls-river", name=f"River of {gname.split()[-1]}",
            via=[mid], costs={"m-days": rng.choice((4, 5, 6)), "m-danger": 1},
            lore="Golden water that runs uphill, toward whoever is homesick.",
        )
        hx, hy = round(160 * math.cos(a), 1), round(160 * math.sin(a), 1)
        river["via"][0] |= {"handleIn": {"x": -hx, "y": -hy}, "handleOut": {"x": hx, "y": hy}}
        els.append(river)

    # the rim: hubs joined in a circle, one gate kept by a key
    for i, (gid, *_rest) in enumerate(CLUSTERS):
        nxt = CLUSTERS[(i + 1) % len(CLUSTERS)][0]
        els.append(
            link(
                f"rim-{gid}", links_l, ("root", hubs[gid]), ("root", hubs[nxt]), style="ls-path",
                costs={"m-days": 2 if gid == "ember" else 7, "m-danger": 2},
                requires=["req-ember"] if gid == "ember" else None,
                name="The Ember Gate" if gid == "ember" else "",
            )
        )
    # wanderers beyond the rim, held by roots, visible only when zoomed in
    for i, angle in enumerate((18, 90, 162, 234, 306)):
        a = math.radians(angle)
        wid = f"wanderer-{i}"
        els.append(world(wid, worlds_l, 1020 * math.cos(a), 1020 * math.sin(a), _name(rng, used), radius=20, style="ws-pale", min_zoom=0.5))
        els.append(link(f"root-{i}", links_l, ("root", "axis"), ("root", wid), style="ls-root", direction="forward", costs={"m-days": 9, "m-danger": 6}))

    els.append(
        {
            "kind": "region", "id": "ashen-waste", "layerId": regions_l, "minZoom": None, "maxZoom": None, "name": "The Ashen Waste",
            "nodes": _blob(530, -730, 130, rng),
            "fill": {"type": "texture", "preset": "noise", "base": "#2a1a14", "ink": "#6b3a26", "scale": 1, "seed": 3, "opacity": 0.8},
            "stroke": None, "lore": "Cinders that remember being stars.",
        }
    )
    title = _empty(TextLook)
    els.append({"kind": "text", "id": "title", "layerId": labels_l, "minZoom": None, "maxZoom": None, "text": "The Woven Cosmos", "styleId": "ts-title",
                "overrides": {**title, "fontSize": 44}, "placement": {"type": "point", "x": 0, "y": -1340, "rotation": 0}})
    els.append({"kind": "text", "id": "sea-label", "layerId": labels_l, "minZoom": None, "maxZoom": None, "text": "The Astral Sea", "styleId": "ts-title",
                "overrides": {**title, "fontSize": 30, "letterSpacing": 0.4},
                "placement": {"type": "path", "nodes": [{"x": -620, "y": 1040, "handleIn": None, "handleOut": {"x": 300, "y": 170}}, {"x": 620, "y": 1040, "handleIn": {"x": -300, "y": 170}, "handleOut": None}], "offset": 0.5, "dy": 0}})
    els.append({"kind": "text", "id": "river-label", "layerId": labels_l, "minZoom": None, "maxZoom": None, "text": "River of Choir", "styleId": "ts-label",
                "overrides": title, "placement": {"type": "link", "linkId": "river-verdant", "offset": 0.5, "dy": -10}})

    # submaps
    for map_id, name, parent_el, count, style in (("axis-inner", "Inside the Axis", "axis", 6, "ws-gilded"), ("deep-below", "Under the Deep", hubs["umbral"], 6, "ws-umbral")):
        layers = [l.model_dump(mode="json", by_alias=True) for l in default_layers(map_id)]
        wl, ll = layers[3]["id"], layers[2]["id"]
        inner: list[Json] = []
        ids = [f"{map_id}-{i}" for i in range(count)]
        for i, wid in enumerate(ids):
            a = 2 * math.pi * i / count - math.pi / 2
            inner.append(world(wid, wl, 260 * math.cos(a), 260 * math.sin(a), _name(rng, used), radius=34, style=style, banner=i == 0,
                               lore="The first hall, where every visitor arrives." if i == 0 else ""))
            inner.append(link(f"{wid}-ring", ll, (map_id, wid), (map_id, ids[(i + 1) % count]), style="ls-path", costs={"m-days": 1}))
        frame = {"center": {"x": 0, "y": 0}, "radius": 360}
        data["maps"].append({"id": map_id, "name": name, "parent": {"mapId": "root", "elementId": parent_el, "frame": frame},
                             "background": {"type": "radial", "cx": 0.5, "cy": 0.5, "stops": [{"offset": 0, "color": "#2b2f3b"}, {"offset": 1, "color": "#11131a"}]},
                             "layers": layers, "elements": inner})
        els.append(link(f"into-{map_id}", links_l, ("root", parent_el), (map_id, ids[0]), style="ls-path", name=f"Way into {name}",
                        requires=["req-ash"] if map_id == "deep-below" else None, costs={"m-days": 1}))
    return ProjectDoc.model_validate(data)


STYLES = ("ws-core", "ws-verdant", "ws-gilded", "ws-infernal", "ws-pale", "ws-umbral")
LINK_STYLES = ("ls-path", "ls-path", "ls-river", "ls-root")


def perf_project_doc(worlds: int = 1000, links: int = 1500, seed: int = 7) -> ProjectDoc:
    """A large flat map: `worlds` on a jittered grid, `links` between grid neighbours, every style in use."""
    rng = random.Random(seed)
    data = new_project_doc(f"Performance ({worlds} worlds, {links} links)").model_dump(mode="json", by_alias=True)
    root = data["maps"][0]
    _bg, _regions, links_l, worlds_l, _labels = (l["id"] for l in root["layers"])
    cols = math.ceil(math.sqrt(worlds * 1.6))
    spacing = 140
    for i in range(worlds):
        r, c = divmod(i, cols)
        x, y = c * spacing + rng.uniform(-30, 30), r * spacing + rng.uniform(-30, 30)
        root["elements"].append(world(f"w{i}", worlds_l, x, y, f"World {i}", radius=rng.choice((18, 22, 26, 30)), style=STYLES[i % len(STYLES)]))
    pairs = [(i, i + 1) for i in range(worlds) if (i + 1) % cols and i + 1 < worlds] + [(i, i + cols) for i in range(worlds - cols)]
    rng.shuffle(pairs)
    if len(pairs) < links:
        raise ValueError(f"a grid of {worlds} worlds has only {len(pairs)} neighbour pairs")
    for k, (a, b) in enumerate(sorted(pairs[:links])):
        root["elements"].append(link(f"l{k}", links_l, ("root", f"w{a}"), ("root", f"w{b}"), style=LINK_STYLES[k % len(LINK_STYLES)], costs={"m-days": 1 + k % 5}))
    return ProjectDoc.model_validate(data)


async def _insert(doc: ProjectDoc, db_path: Path) -> str:
    from .store import ProjectStore

    store = ProjectStore(db_path)
    await store.open()
    try:
        return (await store.create(doc)).id
    finally:
        await store.close()


def main() -> None:
    from .main import DEFAULT_DB

    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--perf", action="store_true", help="the 1000-world performance project instead of the demo")
    parser.add_argument("--json", action="store_true", help="print the document instead of adding it to the database")
    args = parser.parse_args()
    doc = perf_project_doc() if args.perf else demo_project_doc()
    if args.json:
        print(doc.model_dump_json(by_alias=True))
        return
    db_path = Path(os.environ.get("WORLDMAP_DB", DEFAULT_DB))
    db_path.parent.mkdir(parents=True, exist_ok=True)
    project_id = asyncio.run(_insert(doc, db_path))
    port = os.environ.get("WORLDMAP_PORT", "8765")
    print(f"added {doc.name!r} to {db_path}: open http://127.0.0.1:{port}/#/p/{project_id}")


if __name__ == "__main__":
    main()
