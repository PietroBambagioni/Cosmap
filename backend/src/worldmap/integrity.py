"""Whole-document checks that a field-level schema cannot express.

Each issue carries the JSON path (camelCase, as the client sent it) of the
offending field, so the API can return it in a 422.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass

from pydantic import BaseModel

from .schema import (
    Group,
    Link,
    LinkPlacement,
    MapDoc,
    Placement,
    ProjectDoc,
    TextLabel,
    World,
    WorldRef,
)

type Loc = tuple[str | int, ...]


@dataclass(frozen=True, slots=True)
class Issue:
    loc: Loc
    msg: str


@dataclass(frozen=True, slots=True)
class _Located:
    map_index: int
    element_index: int
    map_id: str
    element: object


def integrity_issues(doc: ProjectDoc) -> list[Issue]:
    return _Checker(doc).run()


class _Checker:
    def __init__(self, doc: ProjectDoc) -> None:
        self.doc = doc
        self.issues: list[Issue] = []
        self.maps: dict[str, MapDoc] = {}
        self.elements: dict[str, _Located] = {}

    def run(self) -> list[Issue]:
        self._index()
        world_styles = self._unique_ids(("styles", "world"), (s.id for s in self.doc.styles.world))
        link_styles = self._unique_ids(("styles", "link"), (s.id for s in self.doc.styles.link))
        text_styles = self._unique_ids(("styles", "text"), (s.id for s in self.doc.styles.text))
        metrics = self._unique_ids(("metrics",), (m.id for m in self.doc.metrics))
        requirements = self._unique_ids(("requirements",), (r.id for r in self.doc.requirements))
        self._check_defaults()
        self._check_map_tree()
        self._unique_ids(("views",), (v.id for v in self.doc.views))
        for vi, view in enumerate(self.doc.views):
            self._ref(view.map_id, set(self.maps), ("views", vi, "mapId"), "map")

        for mi, map_doc in enumerate(self.doc.maps):
            layer_ids = self._unique_ids(("maps", mi, "layers"), (layer.id for layer in map_doc.layers))
            for ei, element in enumerate(map_doc.elements):
                loc: Loc = ("maps", mi, "elements", ei)
                if element.layer_id not in layer_ids:
                    self._add((*loc, "layerId"), f"unknown layer {element.layer_id!r} in this map")
                match element:
                    case World():
                        self._ref(element.style_id, world_styles, (*loc, "styleId"), "world style")
                        self._ref(element.label.text_style_id, text_styles, (*loc, "label", "textStyleId"), "text style")
                        if element.group_id is not None:
                            self._same_map_element(element.group_id, Group, map_doc.id, (*loc, "groupId"))
                        self._check_submap(element.submap_id, map_doc.id, element.id, (*loc, "submapId"))
                    case Group():
                        self._ref(element.world_style_id, world_styles, (*loc, "worldStyleId"), "world style")
                        self._ref(element.label.text_style_id, text_styles, (*loc, "label", "textStyleId"), "text style")
                        self._check_placement(element.label.placement, map_doc.id, (*loc, "label", "placement"))
                        self._check_submap(element.submap_id, map_doc.id, element.id, (*loc, "submapId"))
                    case Link():
                        self._check_link(element, map_doc.id, loc, link_styles, metrics, requirements)
                    case TextLabel():
                        self._ref(element.style_id, text_styles, (*loc, "styleId"), "text style")
                        self._check_placement(element.placement, map_doc.id, (*loc, "placement"))
                    case _:
                        pass
        return self.issues

    # --- helpers -------------------------------------------------------------

    def _add(self, loc: Loc, msg: str) -> None:
        self.issues.append(Issue(loc, msg))

    def _unique_ids(self, loc: Loc, ids: Iterable[str]) -> set[str]:
        seen: set[str] = set()
        for index, id_ in enumerate(ids):
            if id_ in seen:
                self._add((*loc, index, "id"), f"duplicate id {id_!r}")
            seen.add(id_)
        return seen

    def _ref(self, id_: str | None, known: set[str], loc: Loc, what: str) -> None:
        if id_ is not None and id_ not in known:
            self._add(loc, f"unknown {what} {id_!r}")

    def _index(self) -> None:
        for mi, map_doc in enumerate(self.doc.maps):
            if map_doc.id in self.maps:
                self._add(("maps", mi, "id"), f"duplicate map id {map_doc.id!r}")
                continue
            self.maps[map_doc.id] = map_doc
            for ei, element in enumerate(map_doc.elements):
                if element.id in self.elements:
                    self._add(("maps", mi, "elements", ei, "id"), f"duplicate element id {element.id!r}")
                    continue
                self.elements[element.id] = _Located(mi, ei, map_doc.id, element)

    def _check_defaults(self) -> None:
        for section in ("world", "link", "text"):
            look: BaseModel = getattr(self.doc.defaults, section)
            for name, field in type(look).model_fields.items():
                if getattr(look, name) is None:
                    self._add(("defaults", section, field.alias or name), "required in the project defaults")

    def _check_map_tree(self) -> None:
        root = self.maps.get(self.doc.root_map_id)
        if root is None:
            self._add(("rootMapId",), f"unknown map {self.doc.root_map_id!r}")
        elif root.parent is not None:
            self._add(("rootMapId",), "the root map must not have a parent")

        for mi, map_doc in enumerate(self.doc.maps):
            loc: Loc = ("maps", mi, "parent")
            if map_doc.id == self.doc.root_map_id:
                continue
            parent = map_doc.parent
            if parent is None:
                self._add(loc, "every map except the root needs a parent")
                continue
            if parent.map_id not in self.maps:
                self._add((*loc, "mapId"), f"unknown map {parent.map_id!r}")
                continue
            opener = self.elements.get(parent.element_id)
            if opener is None or opener.map_id != parent.map_id or not isinstance(opener.element, World | Group):
                self._add((*loc, "elementId"), "must be a world or group in the parent map")
            elif opener.element.submap_id != map_doc.id:
                self._add((*loc, "elementId"), "the opening element does not point to this map")
            if not self._reaches_root(map_doc):
                self._add(loc, "the parent chain does not reach the root map")

    def _reaches_root(self, map_doc: MapDoc) -> bool:
        current: MapDoc | None = map_doc
        for _ in range(len(self.maps) + 1):
            if current is None:
                return False
            if current.id == self.doc.root_map_id:
                return True
            current = self.maps.get(current.parent.map_id) if current.parent else None
        return False

    def _check_submap(self, submap_id: str | None, map_id: str, element_id: str, loc: Loc) -> None:
        if submap_id is None:
            return
        submap = self.maps.get(submap_id)
        if submap is None:
            self._add(loc, f"unknown map {submap_id!r}")
        elif submap.parent is None or submap.parent.map_id != map_id or submap.parent.element_id != element_id:
            self._add(loc, "the submap's parent must be this element")

    def _same_map_element(self, element_id: str, kind: type, map_id: str, loc: Loc) -> None:
        found = self.elements.get(element_id)
        if found is None or found.map_id != map_id or not isinstance(found.element, kind):
            self._add(loc, f"must be a {kind.__name__.lower()} in the same map")

    def _check_placement(self, placement: Placement, map_id: str, loc: Loc) -> None:
        if isinstance(placement, LinkPlacement):
            self._same_map_element(placement.link_id, Link, map_id, (*loc, "linkId"))

    def _world_map(self, ref: WorldRef, loc: Loc) -> str | None:
        found = self.elements.get(ref.world_id)
        if found is None or not isinstance(found.element, World):
            self._add((*loc, "worldId"), f"unknown world {ref.world_id!r}")
            return None
        if found.map_id != ref.map_id:
            self._add((*loc, "mapId"), f"world {ref.world_id!r} is not in map {ref.map_id!r}")
            return None
        return ref.map_id

    def _check_link(
        self,
        link: Link,
        map_id: str,
        loc: Loc,
        link_styles: set[str],
        metrics: set[str],
        requirements: set[str],
    ) -> None:
        self._ref(link.style_id, link_styles, (*loc, "styleId"), "link style")
        for metric_id in link.costs:
            if metric_id not in metrics:
                self._add((*loc, "costs", metric_id), f"unknown metric {metric_id!r}")
        for ri, requirement_id in enumerate(link.requires):
            if requirement_id not in requirements:
                self._add((*loc, "requires", ri), f"unknown requirement {requirement_id!r}")

        if link.source.world_id == link.target.world_id:
            self._add((*loc, "target"), "a link cannot join a world to itself")
        source_map = self._world_map(link.source, (*loc, "source"))
        target_map = self._world_map(link.target, (*loc, "target"))
        if source_map is None or target_map is None:
            return
        # a link may join worlds of any two maps, but is stored with one of its ends
        if map_id not in (source_map, target_map):
            self._add(loc, "a link must be stored in the map of one of its ends")
