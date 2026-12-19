# Worldmap

A personal, local editor for interactive cosmology maps: worlds drawn as illustrated circles, grouped in
haloed clusters, joined by paths, rivers and roots, over textured regions, ornamental rings and text that
follows curves. A finished map can be explored (lore cards, submaps, routes weighted by your own metrics)
in the app or in a single HTML file that opens offline.

Single user, runs on 127.0.0.1. React + TypeScript frontend, FastAPI + SQLite backend.

## Requirements

- [uv](https://docs.astral.sh/uv/) (Python 3.13 is fetched by uv if missing)
- Node.js 22 or newer with npm

## Run

```sh
cd frontend
npm install
npm run build          # the app, into frontend/dist
npm run build:viewer   # the exportable viewer template, into frontend/dist-viewer
cd ../backend
uv run worldmap        # http://127.0.0.1:8765
```

Projects are stored in `~/.worldmap/worldmap.db` and saved automatically while you edit.

To add a ready-made project with invented content (about 60 worlds, 5 groups, 2 submaps):

```sh
cd backend && uv run worldmap-demo
```

`uv run worldmap-demo --perf` adds the 1000-world project used by the performance check instead.

### Settings

| Variable | Default | |
|---|---|---|
| `WORLDMAP_PORT` | `8765` | port on 127.0.0.1 |
| `WORLDMAP_DB` | `~/.worldmap/worldmap.db` | SQLite database |
| `WORLDMAP_STATIC_DIR` | `frontend/dist` | built app to serve |
| `WORLDMAP_VIEWER_TEMPLATE` | `frontend/dist-viewer/viewer.html` | viewer template for HTML export |

### Development

Run the backend (`uv run worldmap`) and, in another shell, `npm run dev` in `frontend/`: Vite serves the app
on http://127.0.0.1:5173 and proxies `/api` to the backend. After changing `backend/src/worldmap/schema.py`,
regenerate the TypeScript types with `npm run gen:types` (a backend test fails while they are stale).

## Using it

- **Edit mode.** Tools: select (V), world (W), link (L), region (R), ornament (O), text (T), pan (H or hold
  Space); a right click on the map puts the tool down and goes back to select. Select with click, Shift-click or a marquee; ⌘D duplicates, ⌘G groups, ⌘Z / ⇧⌘Z undo and redo,
  arrows nudge. The side panel has the inspector, layers, the style library and project settings (route
  metrics, requirements). A world's emblem is edited from its inspector (Add emblem / Edit emblem).
- **Explore mode.** Read-only. Click a world, link, group or region for its lore; enter submaps with the
  badge on a world and go back with the breadcrumb; the Route tab finds the best route between two worlds,
  on any map, given your metric weights and the requirements you hold.
- **Export** (top bar).
  - *PNG*: the current map as it shows at the current zoom level, at 1× to 8× (at most 16384 px a side).
  - *Viewer*: one HTML file with the whole project and the explore mode, fonts included. It needs no server
    and no network: send it to someone or open it from disk.

## Tests

```sh
cd backend && uv run pytest
cd frontend && npm run typecheck && npm run lint && npm run test
cd frontend && npx playwright install chromium   # once
cd frontend && npx playwright test               # end to end; starts its own servers on 8766 and 5174
cd frontend && npm run test:perf                 # timing check on 1000 worlds and 1500 links
```

The timing check runs the production build and fails if the median main-thread work per frame, while
panning or while zooming, reaches 16 ms. On an M4 Pro it is about 5 ms panning and 15 ms zooming.

## Layout

```
backend/src/worldmap/   schema (the project document, the single source of truth), integrity checks,
                        SQLite store with revisions, API, viewer export, demo generators
frontend/src/model/     pure logic: geometry, styles, routes, emblems, contours, visibility
frontend/src/store/     document store with patch-based undo, editor state, autosave
frontend/src/render/    SVG renderers for every element kind
frontend/src/editor/    canvas, tools, panels, inspectors, emblem editor
frontend/src/explore/   lore cards, breadcrumb, routes (shared with the viewer)
frontend/src/export/    PNG export
frontend/src/viewer/    the single-file viewer entry
```

## Credits

- Fonts: Cinzel, Cormorant Garamond and IM Fell English, under the SIL Open Font License, bundled through
  Fontsource.
- Icons for emblems: [game-icons.net](https://game-icons.net), CC BY 3.0. The Credits page (and the
  viewer's) lists the authors of the icons a project uses.
- The look is inspired by fantasy cosmology posters. No artwork or content from any of them is included.
