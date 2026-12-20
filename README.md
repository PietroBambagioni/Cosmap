# Cosmap

Cosmap is a worldbuilding tool for cosmologies: the planes of a setting, what lies inside each of them and
the ways that lead from one to another. You draw the cosmos as an illustrated map and write the lore of every
plane on it. Then you explore it as a reader would: open a plane to see what it contains, follow the paths out
of it, and ask which route a party can take between two worlds, given what each step costs and what the party
carries.

It is a personal project, built for my own immagination. It runs on your machine for a single user, keeps
everything in one SQLite file, and can export a finished map as one HTML file that anyone can open offline.

The idea comes from Damien Mammoliti's cosmology art for Kobold Press, where a whole multiverse is a single
illustrated picture. I wanted that kind of picture in a form I could keep editing as a setting grows, and query
while writing: what touches what, which plane hides inside another, how long and how dangerous a journey is.

## Contents

- [Concepts](#concepts)
- [Travel and routes](#travel-and-routes)
- [Getting started](#getting-started)
- [Using it](#using-it)
- [How it works](#how-it-works)
- [Development](#development)
- [Credits](#credits)

## Concepts

A project is one cosmology. Its parts map onto worldbuilding like this:

| In the story | In Worldmap |
| --- | --- |
| A plane, realm or world | **World**: an illustrated circle with a name, an emblem and lore in Markdown |
| A family of planes | **Group**: worlds that share a style, drawn with a halo and a label |
| A way between planes: road, portal, river, root of a world tree | **Link**: a path between two worlds, one way or both, with travel costs and requirements |
| What lies inside a plane | **Submap**: the map a world or group opens |
| Seas, wastes, borders | **Region**: a closed shape filled with a color, gradient or texture |
| Orbits, suns, moons, asteroid belts | **Ornament**: a ring or figure drawn about a center |
| Names along a river or across the sky | **Text**: on a point, on a curve or along a link |
| Anything else | **Image**: an imported SVG |

Maps nest. The project has one root map; every other map is the inside of a world or group in its parent map.
Links ignore that nesting: a link can join worlds of any two maps, so a portal from the Middle World can lead
straight to a forge three levels down.

```mermaid
flowchart LR
  subgraph root["Root map: The Cosmos"]
    direction TB
    middle(("Middle World"))
    tree(("World Tree"))
    ember(("Ember Reach"))
  end
  subgraph inside["Submap opened by the Ember Reach"]
    direction TB
    forge(("The Forge"))
    ash(("Ash Gate"))
  end
  middle <-->|"Road"| tree
  tree -->|"Root, one way"| forge
  middle -->|"Ember Road, needs the Ember Key"| forge
  forge <--> ash
```

On the root map, the links that reach the Forge are drawn into the Ember Reach's circle. Inside the submap, its
frame (a circle that stands for the Ember Reach's border) has a door for each link that leaves, labelled with
where it leads. Zooming into a world (⌘ or Ctrl + scroll, a pinch, ⌘= or the + button) fades its submap in within it
and then enters it; zooming out comes back.

Two more things shape how a map reads:

- **Semantic zoom.** Every layer and element can have a zoom range, so minor worlds and fine labels appear only
  as you get closer. On the canvas, a world's name smaller than 8 px on screen shows only on hover or when the
  world is selected; the PNG and PDF exports keep every name.
- **Styles.** Worlds, links and text take their look from a style library. A world's look is resolved as
  project default, then its group's world style, then its own style, then its own overrides; a field left empty
  inherits from the level below.

## Travel and routes

The project defines **metrics** (travel time in days by default; add danger, cost in gold, whatever the story
needs) and **requirements** (a key, a rite, a pact). Each link has a cost per metric, falling back to the
metric's default when left blank, and lists the requirements needed to travel it.

The Route tab in explore mode finds the best route between two worlds on any maps. You set how much each metric
weighs and which requirements the party holds. A link counts as usable only if every requirement it lists is
held. The cost of a link is

```text
cost = Σ over metrics m of  wₘ · cₘ / maxₘ
```

where `cₘ` is the link's cost for metric `m`, `maxₘ` the largest cost of `m` over all links of the project
(metrics whose largest cost is 0 are skipped), and the weights `w` are normalized to sum to 1. The search is
Dijkstra over every map at once. Ties go to fewer hops, then to the smaller sequence of ids, so the same
question always gets the same answer.

A route can pass through stops, in order: each leg is the best route from one stop to the next, so a world can
come up twice. It can also keep away from worlds, which are then left out of the search, except the start, the
end and the stops.

The Reach view answers a different question: from one world, where can the party get spending at most so much of
one metric, say within 5 days? It lists every world within that budget, nearest first, and marks each on the map
with what it costs to get there. It counts that metric alone, not the weights; requirements held and worlds to
keep away from apply as for a route.

With the links of the diagram above:

| Link | Between | Travel time | Danger | Needs |
| --- | --- | --- | --- | --- |
| Road | Middle World ↔ World Tree | 2 days | 0 | |
| Root | World Tree → The Forge | 1 day | 3 | |
| Ember Road | Middle World → The Forge | 5 days | 0 | Ember Key |

the route from the Middle World to the Forge depends on what the party cares about and what it carries:

| Weights | Party holds | Route | Totals |
| --- | --- | --- | --- |
| Time only | Ember Key | Road, Root | 3 days, danger 3 |
| Danger only | Ember Key | Ember Road | 5 days, danger 0 |
| Danger only | nothing | Road, Root | 3 days, danger 3 |

## Getting started

### Requirements

- [uv](https://docs.astral.sh/uv/) (it fetches Python 3.13 if missing)
- Node.js 22 or newer, with npm

### Run

```sh
cd frontend
npm install
npm run build          # the app, into frontend/dist
npm run build:viewer   # the exportable viewer template, into frontend/dist-viewer
cd ../backend
uv run worldmap        # http://127.0.0.1:8765
```

Projects are stored in `~/.worldmap/worldmap.db` and saved automatically while you edit.

To see a finished map, add the demo project, "The Woven Cosmos" (invented content: about 60 worlds, 5 groups,
2 submaps, rivers, roots, regions, rings and text on paths):

```sh
cd backend && uv run worldmap-demo
```

`uv run worldmap-demo --perf` adds the 1000-world project used by the performance check instead, and `--json`
prints the document without storing it.

### Settings

| Variable | Default | |
| --- | --- | --- |
| `WORLDMAP_PORT` | `8765` | port on 127.0.0.1 |
| `WORLDMAP_DB` | `~/.worldmap/worldmap.db` | SQLite database |
| `WORLDMAP_STATIC_DIR` | `frontend/dist` | built app to serve |
| `WORLDMAP_VIEWER_TEMPLATE` | `frontend/dist-viewer/viewer.html` | viewer template for HTML export |

The server answers only requests addressed to `localhost`, `127.0.0.1` or `[::1]`; any other host name gets a 400,
so a web page that rebinds its own domain to 127.0.0.1 can't reach the projects. No other site may show the app in
a frame.

## Using it

### Edit mode

A new project's map comes with five layers: Background, Regions, Links, Worlds and Labels. Each tool draws on
the layer that suits it. The side panel holds the inspector, the layers, the maps of the project, the style
library and the project settings (metrics and requirements); in a narrow window, such as a phone's, it is a sheet
under the map that folds down to its tabs. A world's emblem is edited from its inspector (Add emblem / Edit emblem)
with icons and drawn shapes; selected worlds can be moved into a new or existing submap from the inspector too. A
world's inspector also links it to another world of its map (Add link to…), and a link's inspector changes its ends
(From, To). With several elements selected, the inspector's Arrange section aligns their edges or middles, spaces
them evenly across or down, or spaces them evenly round a circle in the order they already go round it. With one
ornament among them, the others go on its ring, or along its arc from end to end.

Under the maps, the Maps tab keeps **views**. Add this view saves the part of the current map the canvas shows: its
center and how much of the map fits across the canvas's shorter side, so the view frames the same part of the map on
any screen. Each view has a name and a caption in Markdown. Go flies back to it, Retake replaces it with what the
canvas shows now, the arrows move it earlier or later and the cross deletes it after asking. In their order, the views
make the project's tour (see [Explore mode](#explore-mode)). Deleting a submap, or the world or group that opens it,
deletes its views as well.

Three fields set what moves in explore mode; the editor always draws the map still. A link look's **Flow** is the
speed, in map units a second, at which dashes run along the line from its source to its target. A world look's
**Pulse** is the length in seconds of one breath of its glow, so a world with no glow has no pulse. An ornament's
**Spin** turns it about its center, in degrees a second, counter-clockwise when negative. 0 everywhere, the default,
keeps the map still.

A **minimap** in the lower right corner shows the whole map with the part in view outlined, or marked with a cross
when the view is too small to outline. Click or drag on it to move the view there. It draws the map as it shows
when fitted whole, simplified: regions, links, ornaments as rings and worlds as dots of their color; in explore mode
it also traces the part of the current route that lies on this map. Its close button hides it and leaves a small
button that brings it back; the browser remembers the choice. It is there in explore mode and in the viewer too, and
never in the PNG or PDF exports. Fitting the view, going to a view and search frame the map in the part of the
canvas that the minimap and the tour card leave clear.

| Key | Action |
| --- | --- |
| V | select (click, Shift-click or marquee) |
| W | world |
| L | link (drag from one world to another) |
| R | region (click to add points, Enter to close, Backspace to drop the last point, Esc to cancel) |
| O | ornament |
| I | image (asks for an SVG file) |
| T | text |
| H, or hold Space | pan |
| Enter | with the World, Ornament, Text or Image tool: place one at the center of the view |
| Right click | put the tool down and go back to select |
| ⌘Z / ⇧⌘Z or ⌘Y | undo / redo |
| ⌘C / ⌘V / ⌘D | copy / paste / duplicate |
| ⌘G | group the selection |
| ⌘A | select all |
| Arrows | nudge the selection (⇧: 10 units); with nothing selected, and in explore mode and the viewer, pan |
| ⌘0 / ⌘= or + / ⌘- or - | fit the view / zoom in / zoom out, into a submap and out of it too |
| Scroll / ⌘ or Ctrl + scroll | pan / zoom; on a touch screen, two fingers pan and a pinch zooms |
| ⌘K | search worlds, groups, links, regions and maps by name, on every map (also in explore mode and the viewer) |
| ← / → / Esc | during a tour, in explore mode and the viewer: previous view / next view / end the tour |
| Delete or Backspace | delete the selection |
| ← / → / Home / End on a tab | switch the side panel's tabs |

Keys without ⌘ act while the map has the focus (click it, or Tab to it); ⌘ shortcuts work anywhere but in a text
field. Elements on a locked or hidden layer stay put when the selection is nudged or dragged.

`art/` has sample SVG emblems and ornaments to try the image tool with.

### Explore mode

Read only. Click (or tap) a world, link, group or region for its lore card. Enter a submap with the badge on a world
and go back with the breadcrumb. The Route tab finds routes and what lies within reach, as described in
[Travel and routes](#travel-and-routes); when there is no route, it says what blocks it. Search (⌘K) goes to anything
by name, on whatever map it is, and opens its lore card; a link with no name is found by the names of its ends. It
leaves out what is on hidden layers. In edit mode it selects what it finds instead.

The Route tab can also color the links by a metric: the more a link costs, the brighter and thicker it is drawn, in one
orange hue on a dark casing so that it reads on any background. A link that needs something the traveller doesn't hold
is a grey dashed line. The key is under the control.

When the project has views, a Tour tab lists them. Play the tour starts from the first view; clicking a view starts
from that one. A card in the lower left corner shows the view's name, where it is in the tour (3 / 7) and its
caption, with buttons for the previous and the next view; ← and → step through the tour and Esc ends it. Between
two views the camera flies: it pulls back far enough for the way to be seen and comes down on the next view. When
that view is on another map, the flight goes through the frames, so a tour can go from the whole cosmos into a
submap and back out. With the system's reduced motion setting on, the camera jumps instead.

What the project sets moving moves: rivers flow, glows breathe, rings turn. A button next to the zoom controls
pauses it all and plays it again; it shows only when something moves. With the system's reduced motion setting on,
the motion starts paused. Only what is in view and large enough to be seen moves: a line less than 2 px wide on
screen, or a world or ornament less than 20 px across, holds still until you zoom in on it.

### Export

From the top bar:

- **PNG**: the current map as it shows at the current zoom level, at 1× to 8× (at most 16384 px a side).
- **PDF atlas**: every map on its own page with every zoom level shown, then the lore, at 2048, 4096 or 8192 px on
  each map's longer side. It opens in any PDF reader (Preview, Edge, a phone) and keeps the explore mode's ways
  around: a world with lore leads to its entry, an enter badge into its submap, a door to the map at the other end,
  the header back up the trail of maps; each entry has a link back to its place on the map, zoomed in. Bookmarks
  follow the map tree. Routes are left out: PDF readers run no scripts.
- **Viewer**: one HTML file with the whole project and the explore mode, routes, the tour and the motion included,
  fonts included. It needs no server and no network: send it to your players or open it from disk.

## How it works

```mermaid
flowchart LR
  app["Editor and explore mode<br/>React, zustand, immer"]
  subgraph server["FastAPI on 127.0.0.1, also serves frontend/dist"]
    direction TB
    api["Projects API"]
    checks["Schema and integrity checks"]
    export["Viewer export"]
  end
  db[("SQLite<br/>~/.worldmap/worldmap.db")]
  template["Viewer template<br/>frontend/dist-viewer"]
  file["cosmos.html<br/>one file, works offline"]
  atlas["cosmos.pdf<br/>written in the browser"]

  app <-->|"project document as JSON"| api
  app -->|"PDF atlas"| atlas
  api --> checks --> db
  db --> export
  template --> export
  export --> file
```

### The project document

A project is one JSON document, defined in `backend/src/worldmap/schema.py` with Pydantic. That file is the
single source of truth: the TypeScript types in `frontend/src/api/types.gen.ts` are generated from it, and a
backend test fails while they are stale.

```mermaid
classDiagram
  direction TB
  class ProjectDoc {
    schemaVersion
    name
    rootMapId
    styles, defaults
  }
  class MapDoc {
    name
    parent: map, opener, frame
    background
  }
  class Element {
    <<union by kind>>
    id
    layerId
    minZoom, maxZoom
  }
  class World {
    groupId
    submapId
    emblem, lore
  }
  class Group {
    submapId
    halo, lore
  }
  class Link {
    source, target: map + world
    costs: metric to number
    requires: requirement ids
  }
  ProjectDoc *-- "1..*" MapDoc : maps
  ProjectDoc *-- "*" Metric : metrics
  ProjectDoc *-- "*" Requirement : requirements
  ProjectDoc *-- "*" View : views
  MapDoc *-- "1..*" Layer : layers
  MapDoc *-- "*" Element : elements
  Element <|-- World
  Element <|-- Group
  Element <|-- Link
  Element <|-- Region
  Element <|-- Ornament
  Element <|-- MapImage
  Element <|-- TextLabel
```

The diagram shows what contains what; everything else is a reference by id. A world names its group and the
submap it opens, and the submap names its opener back in `parent`. A link names a map and a world at each end,
on any two maps, and refers to metrics and requirements by their ids.

Field-level rules (ranges, colors, path data, discriminated unions) live in the schema. Rules that need the
whole document live in `integrity.py`: ids must exist; the root map has no parent; every other map is opened by
a world or group of its parent map and reaches the root through its parents; text placed along a link uses a
link of its own map; the project defaults are complete. Each problem is reported with the JSON path of the
offending field.

Documents are stored as written. When the schema changes, `SCHEMA_VERSION` goes up together with a step in
`migrate.py`, and older documents are upgraded when read; the next save writes the current version.

### Saving

The editor keeps the whole document in memory, with undo and redo as immer patches (the moves of one drag
merge into a single step; the last 500 steps are kept). About 800 ms after the last edit it sends the document
with the revision it started from. The server validates it and writes it only if the stored revision still
matches:

- **200**: saved, the revision goes up by one.
- **409**: another tab saved first. The editor stops saving and turns read-only behind a notice that offers
  Download my version (the document as JSON) or Reload, so two tabs never overwrite each other silently.
- **422**: the document broke a rule; a banner under the top bar lists the issues, and the next edit retries.
- Network errors, 5xx, 408 and 429 are retried every 5 s. Other errors, such as a 404 for a deleted project, stop
  the saving and say why; the next edit tries again.

Leaving the editor saves first; if that fails, the editor asks before it lets the changes go.

### The PDF atlas

The atlas is made in the browser, with no help from the backend. Each map is drawn out of sight by the same
renderers as the canvas, then turned into a JPEG through the PNG export's path. pdf-lib then writes the pages:
the map images, the lore laid out from its Markdown (parsed by the same parser as the lore cards), the links and
the bookmarks. The code that writes the PDF is loaded only on the first export. The lore pages embed only the
glyphs they use, taken from the bundled `.woff` files of Cinzel and Cormorant Garamond (pdf-lib's subsetter cannot
read `.woff2`). Characters outside Latin and Latin Extended print as `?` there; the map images draw every
character the browser can.

### Motion

The motion is CSS animation, so pausing it is a class on the canvas and costs no render. An animation makes the
browser update and repaint what it moves every frame, wherever it is, so each element asks, as the camera moves,
whether it is in view and large enough to be seen, and only then animates. A glow breathes in its fill's opacity: a
transform on an SVG element makes Chrome repaint everything under it each frame, about ten times the cost. The
flowing dashes are drawn in a transparent SVG of their own over the map, on a compositor layer: moving them
repaints that layer, not the blurred glows and textures under the lines. They are drawn over everything, labels
included.

### The offline viewer

`npm run build:viewer` builds a second entry point (`src/viewer-main.tsx`) into one HTML file with its scripts,
styles and fonts inlined, and a `__PROJECT_JSON__` placeholder. On export the backend replaces the placeholder
with the project document, escaped so it cannot close the script tag it sits in. The explore mode is the same
code in the app and in the viewer.

`viewer.html` declares the schema version its viewer reads (`<meta name="worldmap-schema-version">`). The export
refuses a template built for another version with a 503 that says to run `npm run build:viewer`, so a stale
template fails for the author, not for the reader. The exported file carries a Content-Security-Policy that lets it
load nothing from the network: a remote image in lore Markdown stays blank instead of telling a third party who reads
the file.

## Development

Run the backend (`uv run worldmap`) and, in another shell, `npm run dev` in `frontend/`: Vite serves the app
on <http://127.0.0.1:5173> and proxies `/api` to the backend. After changing `backend/src/worldmap/schema.py`,
regenerate the TypeScript types with `npm run gen:types`.

### Tests

```sh
cd backend && uv run pytest
cd frontend && npm run typecheck && npm run lint && npm run test
cd frontend && npx playwright install chromium   # once
cd frontend && npx playwright test               # end to end; starts its own servers on 8766 and 5174
cd frontend && npm run test:perf                 # timing check on 1000 worlds and 1500 links
```

The timing check runs the production build and fails if the median main-thread work per frame, while panning
or while zooming, reaches 16 ms. On an M4 Pro it is about 5 ms panning and 15 ms zooming. It then sets every link
flowing and every glow breathing, and fails if, at rest in explore mode, the work per frame reaches 8 ms or the frame
rate falls under 50 fps; it is about 4 ms, at 60 fps.

Vite allows one dev server per project: stop `npm run dev` before `npx playwright test`, which starts its own.

### Layout

```text
art/                    sample SVG emblems and ornaments, also used by the end-to-end tests
backend/src/worldmap/   schema (the project document), integrity checks, migrations,
                        SQLite store with revisions, API, viewer export, demo generators
frontend/src/model/     pure logic: geometry, styles, routes, emblems, contours, submap frames, visibility
frontend/src/store/     document store with patch-based undo, editor state, autosave
frontend/src/render/    SVG renderers for every element kind
frontend/src/editor/    canvas, tools, panels, inspectors, emblem editor
frontend/src/explore/   lore cards, breadcrumb, routes (shared with the viewer)
frontend/src/export/    PNG export and PDF atlas
frontend/src/viewer/    the single-file viewer entry
frontend/e2e/           Playwright tests
```

## Credits

- Inspiration: the cosmology art of Damien Mammoliti for Kobold Press. Worldmap is an unofficial personal
  project, not affiliated with or endorsed by Kobold Press or the artist, and includes no artwork or content
  from them.
- Fonts: Cinzel, Cormorant Garamond and IM Fell English, under the SIL Open Font License, bundled through
  Fontsource.
- Icons for emblems: [game-icons.net](https://game-icons.net), CC BY 3.0. The Credits page (and the
  viewer's) lists the authors of the icons a project uses.
