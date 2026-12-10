# Oltin Residences — Luxury Real Estate in Tashkent

A luxury property site for Tashkent. Every listing has an interactive 3D model you can orbit, zoom and switch between day and night.

## Run

```
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

## Structure

- `index.html`: page layout (hero, collection, 3D tour, map, services, contact, property modal)
- `src/data.js`: listings (demo data). Add or edit properties here. `model` sets how the 3D model is generated.
- `src/models.js`: procedural 3D builders: `villa`, `mansion`, `tower` (penthouse / sky apartment) and the hero city
- `src/viewer.js`: reusable Three.js viewer (lighting, day/night, orbit controls, snapshots)
- `src/main.js`: UI logic: filters, USD/UZS currency, saved list, modal, mortgage calculator, Leaflet map, contact form
- `src/style.css`: styling

## Model options (`model` in data.js)

| kind | options |
|---|---|
| `villa` | `floors`, `width`, `depth`, `palette` (white/wood/dark/stone/cream), `seed`, `mountains`, `lake` |
| `mansion` | `palette`, `seed`, `grand` |
| `tower` | `floors`, `width`, `shape` (square/round/twist), `highlight` (`'top'` for a penthouse, or a floor number), `palette`, `seed` |

All listings are fictional. The contact form saves to localStorage only, because there is no backend yet.
