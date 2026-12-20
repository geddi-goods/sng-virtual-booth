# Virtual Booth

A 3D planning tool for art fair booths. Set the booth's size and walls, add photos of works with
their real dimensions, and hang, move and remove them on the walls. Starts with Frieze London Focus
defaults (5.5 × 5 m, 3.5 m white walls, grey carpet, open to the aisle).

## Run it locally

Needs [Node.js](https://nodejs.org) 20 or newer.

```sh
npm install
npm run dev
```

Then open the address it prints (usually http://localhost:5173).

## Using it

- **Add works:** click or drop photos into *Add photos of works*, then set each work's height and
  width in cm. Proportions follow the photo unless you untick *Keep the photo's proportions*.
- **Hang:** drag a work from the list onto a wall, drop photos straight onto a wall, or press *Hang*.
- **Move:** drag a work along the walls (it can cross onto another wall). Arrow keys nudge 1 cm,
  shift + arrow 10 cm. Untick *Keep height while dragging* to move it up and down too.
- **Remove:** *Off* / *Take off wall* (or the Delete key) puts it back in storage; *Delete* removes it.
- **Views:** Overview (orbit), Eye level (drag to look, W A S D to walk), Plan (top-down).
- **Saving:** your layout is kept in this browser automatically. *Save preset* downloads a
  `.booth.json` file with the layout and images, which anyone can open with *Open preset*.

## Publish on GitHub Pages

1. On GitHub, open the repo's **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Push to `main`. The workflow in `.github/workflows/deploy.yml` builds the app and publishes it to
   `https://<your-user>.github.io/sng-virtual-booth/`. Progress shows under the **Actions** tab.

To build by hand: `npm run build` puts the static site in `dist/`.
