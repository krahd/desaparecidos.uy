# Están en todas partes / local Composer

Use a browser to choose the rhythm, positioning, portrait order, closing text
and render settings. The Composer edits an existing crop plan; it does not crawl,
match, generate likenesses or publish anything. A photograph that contributed no
crop can pass quickly with recognisable contrast, while a matched photograph can
pause before its actual crop travels to the developing portrait.

## Run from the checkout

Keep the private `Estan-Composer.zip` delivered separately. From the repository root:

```sh
python3 scripts/estan-composer/build.py --from-bundle ~/Downloads/Estan-Composer.zip
open -a "Google Chrome" outputs/composer/Estan-Composer.html
```

Or unzip the delivered bundle and open its `Estan-Composer.html` in desktop Chrome
without building anything. The build command reuses only the embedded media
data, not the HTML or JavaScript from the archive. It uses Python's standard
library and requires no server, JavaScript build step or network connection.
Supply `--media` instead for a compatible local media JSON. Do not add either
private input or the resulting HTML to Git.

## Edit and render

- Start with **Search sweep** or compare it with **Brisk** and **More readable**.
  Passing photo, Match pause and Fragment travel are independent timing controls.
  Later pace shortens the later transfers. Controls and timeline use 24 fps.
- In **Search layout** or **Closing layout**, drag the elements or use
  **Position & scale**. The guides are for editing only.
- Tick and reorder the portraits independently. Change or clear each closing
  text. Set its font family, weight and alignment in **Typography**; a custom
  font name uses the font installed on this computer. **Closing timing** sets
  the portrait move, search fade, text delay, text fade-in, hold and final
  fade-out independently. Use **Save settings** to carry a composition to another session or
  browser, and **Open settings** to recover it. The JSON contains settings only.
- Select 540p, 720p or 1080p and use **Render video**. Desktop Chrome/Chromium
  encodes a silent WebM locally. Keep the page open during export.

The delivered private asset pack contains two portrait plans. It is not a
catalogue-wide editor or a public exhibition release. Do not upload source
media, generated HTML, settings with private material, or review videos to Git.
Reviewer-only image screening does not establish reuse rights.

## Verification

`python3 -m py_compile scripts/estan-composer/build.py` and
`node --check scripts/estan-composer/app.js` check the source. A local browser
smoke test should open the generated HTML, drag a layer, alter timing, caption and typography,
reorder or exclude a portrait, save and reopen settings, and play the resulting
WebM. The video path uses the same frame renderer as the preview, without editor
guides. Chromium export has been tested; Safari export is not claimed.
