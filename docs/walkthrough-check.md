# Test 15: walkthrough PDF (version 3.3)

Run on 2026-12-06 in headless Chromium on a Linux server, with the app's own "Make a fresh PDF" button.

| Expected | Observed |
|---|---|
| A complete PDF with no blank screens | The app reported 74 screens captured, none blank. Page thumbnails were also looked at. |
| No page overflow or clipped headings and buttons at 320, 360, 390, 430, 768, 1280 and 1920 pixels | None on the routes visited (first run found a squeezed dashboard heading; fixed and re-run). |

Not run on a physical phone or in Google AI Studio.
