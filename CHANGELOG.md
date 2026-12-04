# Changelog

## 1.2.2

- Added resource limits when opening photos, projects, and PixelLab imports to reduce the risk of crashing on unusually large or malformed files.
- Added a repeatable release test covering the editor tools, sample actions, package integrity, and Windows layouts.

## 1.2.1

- Use the native Windows frame so maximized windows respect the taskbar and restored windows no longer show dark strips around the client area.
- Keep the Home create button entirely inside the bottom navigation.
- Show the full clickable LayerCraft website address in About.

## 1.2.0

- Unified the toolbar, editing, navigation, and Windows caption icons in a single theme-aware vector set.
- Added dark and light contrast, clearer focus states, and a labeled Export action.
- Refreshed the Home photography and reduced the intensity of card effects.
- Promoted the slogan and website in Home, About, and Me; simplified About's privacy and notices copy.

## 1.1.0

- Replaced eight bundled demo photographs with original generated artwork.
- Home shows only built-in samples; the unfinished Replay button is hidden.
- Ctrl+S saves the layered project; exporting leaves unsaved project state intact.
- Saves and exports preserve the prior destination if writing fails.
- Closing prompts to save the editable project instead of flattening it.
- Rebuilt x64 setup EXE, MSI, and Store MSIX packaging; corrected the Store identity.

## 1.0.0

- First Windows release (NSIS setup, per-machine MSI, and Store MSIX packaging).
- Bundled CC0 preview photographs.
- Added About, Credits, and Privacy Policy links (`https://www.layercraft.pics/privacy`).
