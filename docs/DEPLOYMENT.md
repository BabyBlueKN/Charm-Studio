# Deployment

Charm Studio is a static web application: after the build there is no server code. Everything (geometry
kernel, artwork tracing, text, export) runs in the visitor's browser, and projects are kept in the
browser's IndexedDB or saved as files.

## Build

```powershell
npm ci
npm run lint
npm run typecheck
npm test
npm run build            # output: apps/web/dist
npm run test:e2e:prod    # serves dist/ with the production CSP and runs the smoke test
```

The same steps run in GitHub Actions on every push and pull request (`.github/workflows/ci.yml`). Pushing a
tag `v*` also keeps `apps/web/dist` as a build artifact for 90 days. Deploying to a host is deliberately a
manual step, so nothing is published without the owner choosing to.

`npm run validate` (FreeCAD, trimesh and the installed Bambu Studio) does not run in CI; run it on the
development machine before a release.

## Hosting requirements

Any static host works (GitHub Pages, Netlify, Cloudflare Pages, S3 + CloudFront, nginx). The app must be
served over HTTPS (Web Locks, file pickers and workers need a secure context) from the site root, or
rebuilt with Vite's `base` option for a sub-path.

| Requirement | Why |
|---|---|
| `.wasm` served as `application/wasm` | Streaming compilation of the OCCT (22.9 MB) and HarfBuzz (0.4 MB) modules |
| Long cache for `assets/*` (file names are content-hashed), no cache for `index.html` | Fast repeat loads, immediate updates |
| Compression (gzip or brotli) | gzip shrinks the OCCT module from 22.9 MB to 7.2 MB |
| Optional: a `Content-Security-Policy` header equal to the `<meta>` policy in `dist/index.html` | The meta tag already applies it; a header also covers `frame-ancestors`. Send it with the page only: a worker follows the header of its own file, and the geometry kernel does not start in a worker with these rules (`npm run host` failed so, 2026-12-22) |

Example nginx block:

```nginx
location / {
  root /srv/charm-studio/dist;
  try_files $uri /index.html;
  # nginx's own mime.types has wasm since 1.21.0. A types block here would replace the whole list.
  location /assets/ {
    add_header Cache-Control "public, max-age=31536000, immutable";
    add_header X-Content-Type-Options nosniff;
    add_header Referrer-Policy no-referrer;
  }
  location = /index.html {
    add_header Cache-Control "no-cache";
    add_header X-Content-Type-Options nosniff;
    add_header Referrer-Policy no-referrer;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://api.runpod.ai https://*.proxy.runpod.net; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
  }
  add_header X-Content-Type-Options nosniff;
  add_header Referrer-Policy no-referrer;
}
```

## On the owner's desktop PC, for their own devices

The owner hosts the app on their own PC and opens it from their other devices through [Tailscale](https://tailscale.com), a private
network they sign in to (decided 2026-12-22). Nothing is public, and no router or firewall port is opened.

```powershell
npm ci
npm run build
npm run host                       # http://127.0.0.1:4180, on this PC only
tailscale serve --bg 4180          # once: gives the app an https address on the private network
```

`tailscale serve` shows the address, `https://<PC name>.<network name>.ts.net`; the first time it may ask to turn on HTTPS
certificates for the network. `tailscale serve status` shows what is shared, and `tailscale serve --bg 4180 off` ends it. Sharing comes back by itself after
a restart of the PC; `npm run host` does not and has to be started again.

`tools/host.mjs` hands out the finished files of `apps/web/dist` and nothing else, unless the folder for designs, slicing or the printers below are switched on. It has no assistant chat, MCP or photo redraw, so
those do not work through it: they still need the app opened on the PC itself (`npm run mcp`). What Tailscale passes on is answered
only when it says who is signed in, and never when it comes from Tailscale **Funnel**, which is public. Do not use Funnel. Anyone who
is let into the private network, or whom this PC is shared with in Tailscale, can open the app.

After an update: `git pull`, `npm ci`, `npm run build`, then stop `npm run host` (Ctrl+C) and start it again: it keeps serving the build it
started with.

Designs stay in the browser of each device, and separately for each address: a design made at `127.0.0.1` is not at the `ts.net` address.
Save the design as a file to move it, or switch on the folder below.

**Every program that runs on this PC as you is trusted.** This holds for the designs and the lists, for slicing and for the printers below. The server hears only
this PC and believes the name that Tailscale puts on a request. From the network, and from another website, nobody can write that name. A program
on this PC can: one that knows your login and the address of the app can read, change and delete designs and lists, have projects
sliced and see the printers. A program that runs as you could open those files without the server anyway. Another account on this PC could do it too if it can read
your settings, so keep the settings and the folder of the app where only you can read and change them, and do not switch these parts on where you share the PC with somebody who
may not see your designs. The access code of a printer is never given out this way.

The same is true of the helper that `npm run mcp` and `npm run dev` start: the page introduces itself to it without asking you for a code, and another program on this
PC could do the same while it runs. It could then use up your ChatGPT or Claude allowance or have a rented graphics computer removed; it cannot rent one.

### One folder for the designs of the phone and the computer

**Off by default.** Switch it on only after the security review in [PHONE_AND_COMPUTER.md](design/PHONE_AND_COMPUTER.md). Set all three before `npm run host`:

```powershell
$env:CHARM_DESIGNS_FOLDER = "<full path>\Charm Studio"          # made when it is not there; the folder above it must exist
$env:CHARM_DESIGNS_LOGIN  = "<your Tailscale login>"            # the only one that may use it
$env:CHARM_DESIGNS_SITE   = "https://<PC name>.<network name>.ts.net"   # exactly the address of the app, no slash at the end
npm run host
```

The server then says "Designs are kept in the folder that was set", or what is wrong with a setting; the app itself opens in both cases.
Keep the values out of the repository.

- **Open the app at its `ts.net` address on the computer too.** At `127.0.0.1` nobody is signed in, so the folder is not offered there.
  Designs that were made at `127.0.0.1` stay there: save them as files and open those at the `ts.net` address.
- It needs `npm ci` with the development packages (`tsx`), as the build does.
- Put the folder where your backup finds it. Do not make it a link. Run only one server on it.
- To switch it off, start the server without the three settings. The files stay, and each device keeps its own copies.

**The filaments of the Inventory and My shapes in the same folder** have one more switch, off by default. It works only together with the three above, and
only after the review of "The two lists" in [PHONE_AND_COMPUTER.md](design/PHONE_AND_COMPUTER.md):

```powershell
$env:CHARM_DESIGNS_LISTS = "on"      # exactly this word; anything else leaves it off and says so
```

The server then also says "My filaments and My shapes too." The filaments are `Filaments.csv` in that folder, which opens in Excel ([INVENTORY.md](design/INVENTORY.md)); a `my-filaments.json` from before is taken over once and kept in `deleted`. Before the first time, save both to files: "Save as CSV" in Inventory, under "Add filaments", and
"Save all to a file" in My shapes, on each device. To check it: `/__charm_status` at the `ts.net` address says `"lists":true` for you and for nobody else, and both lists show
"On phone and computer". To switch it off, leave the setting out: the lists stay on each device as they are then. If the app says
that a list on the computer is damaged, move that file out of the folder; it is made anew from the devices. For the filaments, mend the line that the app names instead.

### Slicing with Bambu Studio on this PC

**Off by default.** The Print page uses it for "Show the layers"; without it the page has no such button and says where to go. Its security was reviewed on 2026-12-23 ([PRINT_WORKSPACE.md](design/PRINT_WORKSPACE.md)); after switching it on, check that only the owner is told `"slicer":true` by `/__charm_status`. Set all three before `npm run host`:

```powershell
$env:CHARM_SLICER       = "on"                             # or the full path of bambu-studio.exe, if it is not in C:\Program Files\Bambu Studio
$env:CHARM_SLICER_LOGIN = "<your Tailscale login>"         # the only one that may use it
$env:CHARM_SLICER_SITE  = "https://<PC name>.<network name>.ts.net"   # exactly the address of the app, no slash at the end
npm run host
```

The server then says "Slicing is switched on", or what is wrong with a setting; the app itself opens in both cases. It needs the development
packages (`tsx`) and Node 22.18 or newer. Bambu Studio may be open meanwhile: its window and its settings are left alone. Projects are sliced in
`charm-slicer-<port>` below the temporary folder, which the server empties when it starts. Nothing is sent to a printer.

To check it: at the app's `ts.net` address, `/__charm_status` opened in a tab says `"slicer":true` for you and the Print page has "Show the layers". With another sign-in of the
network, and at `http://127.0.0.1:<port>` (also on this PC), it must not say so, and the button must not be there. The app must not be shared with Tailscale Funnel.

### The printers at home

**Off by default.** The tab Printers then shows how the printers are, their temperatures, what is in the slots of the AMS and, for A1 and P1, the camera picture; Print says which filaments to load. It only listens: it cannot start, stop or change a print ([PRINTER_LINK.md](design/PRINTER_LINK.md)). It has been tried with a pretended printer only, never with a real one. A second reader has read how the access code is kept and sent, and how the filaments are matched (2026-12-29); that was the code, not a test with a printer.

First, on this PC, once for each printer. It asks for the name, the model, the IP address, the serial number and the access code; all are on the printer's screen. They are kept in `.charm-studio\printers.json` in your user folder, or where `CHARM_PRINTERS` says:

```powershell
npm run printers:add
```

Then set all three before `npm run host`:

```powershell
$env:CHARM_PRINTERS       = "$HOME\.charm-studio\printers.json"      # a full path, never in the folder of the app or of another repository
$env:CHARM_PRINTERS_LOGIN = "<your Tailscale login>"               # the only one that may see them
$env:CHARM_PRINTERS_SITE  = "https://<PC name>.<network name>.ts.net"   # exactly the address of the app, no slash at the end
npm run host
```

- Make the first connection at home, in a network you trust: the certificate that a printer shows then is kept in `printers.json.seen.json`, and from then on only that one is given the access code. After a new mainboard, or for a printer that the page calls "Not recognized" for a known reason, run `npm run printers:add` for it again and answer yes when it asks whether to forget the certificate; then start the server again. Two servers may use the same file. "Certificate not saved" means that this file cannot be written: the access code was then not sent, and it is tried again.
- A printer that gets another address from the router is "Not reachable": give it a fixed one in the router, or add it again.
- Nothing has to be changed at the printer: no LAN mode, no Developer Mode. The access code is a password: type it only on this PC, and do not send it to anyone.
- To check it: `/__charm_status` at the `ts.net` address says `"printers":true` for you and for nobody else.
- **The limit:** the server hears only this PC and believes what Tailscale says about who asks. Another account or program on this PC could pretend to be you and see what the printers are doing: their names, what they print, what is in the slots, and the camera picture of an A1 or P1, which can show your home. It cannot get the access code this way, and it cannot start, stop or change a print. Do not switch this on where you share the PC with somebody who may not see that.

## Before publishing

- Decide the open licence question about the bundled Bambu Studio preset files (AGPL-3.0 data,
  `THIRD_PARTY_LICENSES`). A public deployment distributes them.
- Run the release checklist (`docs/RELEASE_CHECKLIST.md`).

## Data and updates

Projects stay in the visitor's browser. A new version reads projects of every earlier schema (migrations in
`packages/document/src/serialize.ts`); a project saved by a newer version is refused with a message rather
than misread. Clearing site data removes autosaves, so users should keep `.wcad` files of important work.
