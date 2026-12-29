# Printer link: what the printers at home say, and handing them a file

Owner, 2026-12-28: "research this plug in and implement the same thing to Charm Studio", about a network plugin for OrcaSlicer that prints over Bambu's cloud, shows the camera from away and reads the AMS. Roadmap: W-85. **Everything here was tried with a pretended printer only. No real printer was asked or told anything.**

**Decided by the lead:** the same comforts, by ways that Bambu allows. That plugin holds a secret taken out of Bambu's own program, signs commands with certificates that it fetches with it, and names itself Bambu Studio to Bambu's cloud. Bambu wrote on 2026-05-07 that this is not allowed ([blog](https://blog.bambulab.com/setting-the-record-straight-on-cloud-access-and-community/)). We use neither the secret nor the certificates, and no code of it (AGPL-3.0).

## What each way can do (looked up 2026-12-29)

| Way | Starts a print | Status and AMS | Camera |
|---|---|---|---|
| **Listening at home with the access code**, the printer stays in Bambu's cloud | No: the printer refuses commands from other programs since A1 firmware 01.05.00.00 ([history](https://wiki.bambulab.com/en/a1/manual/a1-firmware-release-history)). Bambu says the same of its other series; for the X2D by name we found nothing | Yes: "Sending printer status updates, such as MQTT status pushes" is not affected ([Bambu](https://wiki.bambulab.com/en/software/third-party-integration)) | A1: pictures, port 6000. X2D: a video stream, port 322, after "LAN Only Liveview" was switched on at the printer |
| **Bambu Studio** opened with our file | Yes, the person presses Print there | In its window | In its window |
| **Bambu Connect** (beta), by its [link](https://wiki.bambulab.com/en/software/bambu-connect) `bambu-connect://import-file` | Yes, the person sends it there. It takes a sliced file | In its window | Not yet |
| **[Developer Mode](https://wiki.bambulab.com/en/knowledge-sharing/enable-developer-mode)** | Yes, by any program at home | Yes | Yes |

Developer Mode takes the printer out of Bambu's cloud: no Bambu Handy, no print history, and Bambu gives no support for it. It is a choice of the owner, at the printer.

From away it is the same: the page asks the owner's own computer at home through Tailscale, and that computer hears the printers. Not possible without the plugin's secret: a button that starts a print while the printer stays in Bambu's cloud.

**How well it is known:** Bambu documents the link of Bambu Connect. It does not document what the printers say, nor the ports. These are known from open projects that read the same ([ha-bambulab](https://github.com/greghesp/ha-bambulab), MIT; [OpenBambuAPI](https://github.com/Doridian/OpenBambuAPI)); both know the A1, and the first also the X2D. Bambu can change them with any firmware. So whatever is missing or strange is left out and never guessed.

## Built: status and AMS slots

- **On the Print page** (`apps/web/src/printers/`): one button with a line for each printer, such as "Printing 43 %, 1 h 20 min left"; opened, the name of the print, layers and what is in every slot. It is not there when no printer is set up.
- **"What goes where"** takes over what is in the printer of the plate, by itself (`place.ts`): a filament that is in the printer gets the slot where it is; the others get an empty slot, and only then one that this plate does not need, with what has to come out. A roll of Bambu Lab with a chip has to be of the same line, another one only of the same material, and the two have to look the same (the limit for "very close"). The saved file stays as it was: Bambu Studio numbers its filaments in its own way, and the help says to check the slots in its window.
- **On the computer** (`tools/printers.ts`, `tools/mqttListen.ts`): hears the printers and answers the page. It listens only while a page asks, and stops 90 s after.

Not yet: choosing filaments for a figure from what is in the printer; one printer of a kind only where there are several (the first that answers).

## Built: "Open on the computer"

- **On the Print page**, beside Save (`OpenThere.tsx`, `studio.ts`): the very file that Save would give, after the same look at its layers, opens in Bambu Studio on the owner's computer, also when the page is on another device. It is there only where it is switched on. It counts as saved for the Inventory; a file that did not open does not.
- **Nothing prints.** The person looks at it there and presses Print there. The page says what to check first: the right printer, an empty plate, each filament in its slot. It cannot see whether a plate is empty.
- **On the computer** (`tools/openStudio.ts`): puts the file into one folder by a name that is not there yet, and starts Bambu Studio with it.
- **Bambu Connect is not built.** It takes only a sliced file, which we do not write, and it is not on the owner's computer. Bambu Studio does the same for a file that is not sliced.
- Not there on the phone's own Save sheet yet.

## Built: the camera picture of the A1

- **On the Print page**, in the opened list of the printers (`Camera.tsx`): a new picture every two seconds, only while the list is open and the page is seen. When none comes for a while the old one goes, because it would look like now.
- **On the computer** (`tools/camera.ts`): signs in at port 6000 with the access code, reads one JPEG after another and keeps the newest in memory. It lets go 12 s after the last question. A1, A1 mini, P1P and P1S.
- **Not the X2D:** it sends video (port 322), which needs a decoder such as ffmpeg on the computer, and "LAN Only Liveview" switched on at the printer. A decision for the lead.
- If the camera shows another certificate than the printer does, there is no picture. Whether a real A1 shows the same one on both ports was not seen; if it does not, this part has to change before it can work.

## Security

- **Who:** off unless `CHARM_PRINTERS` and its two companions are set ([DEPLOYMENT](../DEPLOYMENT.md)). Only the owner's sign-in, at the app's own address, from the app itself, never through Funnel: the same code as for the slicer (`ownerOnly.ts`).
- **What:** `GET /__charm_printers`, and `/<number>/picture` below it for the camera, nothing else. No request names an address, a printer or a command.
- **It cannot control a printer.** The listener can sign in, subscribe to the reports of the printer and ask once for the full state. There is no other message in it, and no function that takes one. A test holds this.
- **The access code** is in one file on the computer, outside the folder of the app; the server does not start this part otherwise. `npm run printers:add` asks for it there and does not show it. It is in no answer, log or message of an error, and neither are the address and the serial number. Only addresses of a home network are taken.
- **To whom the code is given:** the certificate of the printer has to be made out to its serial number, and be the same as the first time (kept in `<file>.seen.json`). Both are looked at before the code is sent. **Left:** the first time nobody can tell a printer from a device at home that pretends to be it, so the first connection should be made in a home network one trusts.
- **What a printer says** is not trusted: 512 KB for a message, only known fields are kept, texts are cut and shown as text.
- **Opening a file** (`POST /__charm_studio`) is a switch of its own (`CHARM_OPEN`), for the same person by the same checks, 12 times a minute at most and one at a time. No request names a folder, a program or an option. The project is read and written anew by the check of the slicer, which refuses settings that start programs, so Bambu Studio never gets the file that was sent. The name is cleaned; nothing is overwritten or deleted. Unlike the slicer it is the owner's own window, with the owner's own settings.
- **The camera picture** can show a home. It goes to the owner only, by the same checks, is never written to the disk and not kept by the browser. The access code goes to the camera only when it shows the very certificate that the printer has shown; nothing but the sign-in is sent to it.
- **Not covered:** a program on the owner's computer that can read the owner's files can read the access code too. It opens the view of the printer; with Developer Mode on, it opens everything.

## Next

1. The camera of the X2D: a decision for the lead, see above.
2. Sending by ourselves, only with Developer Mode and only if the owner wants it.
