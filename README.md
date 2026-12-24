# LCARS theme for Herdr

A Star Trek LCARS-style layout for the [Herdr](https://herdr.dev) desktop app (herdr-app).

![LCARS layout](mods/lcars/preview.png)

## Credits

This theme started from Josef Kuepker's [LCARS layout](https://herdr.dev/layouts/jkuepker/herdr-layouts--lcars/) on the Herdr marketplace ([source](https://github.com/jkuepker/herdr-layouts/tree/main/lcars), MIT). The frame, palette, elbows, status arm and Shepherdr integration come from that layout. This version adds:

- the swoop
- spaces grouped by machine
- agents in status sections, pinned to the bottom of the sidebar
- scrolling lists
- tabs on the swoop with the title beside them

## What it looks like

- **Frame:** an orange top elbow and a bottom elbow, with coloured arms in the LCARS style.
- **Swoop:** a band in the active space's colour runs from that space in the sidebar, up beside the panes and across the top above the tabs.
- **Spaces:** grouped under a header for each machine. Each space is a one-line block, and the active one joins the swoop.
- **Agents:** pinned to the bottom of the sidebar, in sections for Needs You, Working, Finished and Standing By, one line per agent. The list scrolls when it is long.
- **Tabs:** pills along the top, the current one dropping into the orange pane border like a folder tab, with the stardate and the space name on the right.
- **Status arm:** counts of working, waiting and finished agents, the number of machines, the command palette shortcut and the clock.
- **Tab names:** the small `tab-namer` mod (it draws nothing) names tabs from what runs in them: the agent, or the program and its last command. A tab you named yourself keeps your name.
- **Sounds:** the sidebar plays a chirp when you switch space or tab, and dragging a tab to a new place has its own. For needs-you and finished, point `sounds.blocked` and `sounds.done` in `settings.json` at your own files. It uses the chirps in `~/projects/pi-config/sounds` (or `~/.pi/agent/sounds`, which overrides them) and is silent if neither exists.
- **Shepherdr:** if Shepherdr is running locally, the sidebar shows what is waiting on you. Without it you get one grey "Shepherdr offline" slab.

Right-click anywhere in the frame for Herdr's own menus (rename, close, split, worktrees). The gear in the bottom elbow opens Settings.

## Install

Copy the two mods and the layout into your Herdr app config directory (`~/.config/herdr-app` on macOS and Linux):

```sh
git clone https://github.com/KennethDale/lcars-herdr-theme.git
cp -R lcars-herdr-theme/mods/lcars lcars-herdr-theme/mods/tab-namer ~/.config/herdr-app/mods/
cp lcars-herdr-theme/layouts/lcars.json ~/.config/herdr-app/layouts/
```

Then switch to it with `ctrl-shift-l` (cycles layouts) or `herdr-app do layout.switch '{"name":"lcars"}'`. Herdr reloads mods and layouts as soon as they are saved.

If a layout ever leaves you stuck, `ctrl-alt-shift-escape` always goes back to Herdr's default layout.

## Recommended terminal fonts

The frame uses the bundled Antonio for its labels. For the terminal panes, these monospace fonts suit the look:

- Class Coder
- Iosevka
- ModeNine
- Monofur

![Font samples](docs/fonts/samples.png)

Install one, then pick it in Herdr's Settings (the `font` setting).

## Tweaking

The sizes and colours are constants near the top of `mods/lcars/main.js`:

- `C`: the palette
- `SIDE`: the sidebar width
- `SWOOP`: the swoop's thickness
- `RADIUS`: the inner corner radius
- `PAD`: the gap around the panes
- `PILL_H`: the tab height

The block sizes, the pane border and the macOS window-button position (`traffic_lights`) are in `layouts/lcars.json`.

Built and tested with herdr-app 0.1.21 on macOS.

## License

The code is under the MIT license, with Josef Kuepker's copyright on the original layout kept alongside. The bundled Antonio fonts are under the SIL Open Font License 1.1.
