# Modler prototype

A touch-first 3D modeler for tablets, in the spirit of Blender. It runs in the web browser, and can be installed as an app that works without a connection.

**Try it:** https://kagamins.github.io/Modeler/

This is an early prototype. Your work is kept in your own browser on that device, so use **Menu > Save project file** for anything you want to keep.

## Install it and use it offline

Open the link once while online. After that, everything works with no internet connection, including opening and exporting files.

- **Android, Windows, Chromebook (Chrome or Edge):** tap **Install app** on the first screen (later under Menu > Gestures), or use the browser menu.
- **iPad and iPhone (Safari):** Share > **Add to Home Screen**, then open it from there once while online.

When you are online and a new version is out, the app offers to update.

## Controls

| Input | What it does |
| --- | --- |
| One finger or left mouse drag | Orbit |
| Two fingers | Pan and zoom |
| Mouse wheel | Zoom |
| Tap | Select |
| Tool button, then drag | Run the tool |
| Long press or right click | Pie menu |
| Two-finger tap | Undo |

It opens .blend, FBX (binary), glTF/GLB, OBJ, STL, PLY, 3MF and DAE files, and exports GLB, FBX, OBJ, DAE, STL, 3MF and PLY.

## Report a problem

[Open an issue](https://github.com/Kagamins/Modeler/issues) with your device, your browser and what you were doing.

## Run it locally

There is no build step. Serve this folder and open the address it prints:

```
python3 -m http.server
```

Third-party: the [Barlow](https://github.com/jpt/barlow) font (OFL, `fonts/`), [three.js](https://threejs.org) (MIT, `vendor/`) and [fzstd](https://github.com/101arrowz/fzstd) (MIT, `fzstd.js`).
