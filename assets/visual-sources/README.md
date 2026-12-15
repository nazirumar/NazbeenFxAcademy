# Visual source assets

These are the high-resolution source originals for the Nazbeen Academy visual suite.

- `svg/` — resolution-independent source artwork.
- `png/` — rasterized originals at the authored dimensions.
- `../public/images/` — optimized WebP copies used by the website.

Regenerate every source and optimized copy with:

```bash
npm run assets:generate
```

The generator is deterministic and uses only the brand palette defined in
`scripts/generate-visual-assets.mjs`. It does not call an external image service.
