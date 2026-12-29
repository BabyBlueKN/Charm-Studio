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
- **"What goes where"** takes over what is in the printer of the plate, by itself (`place.ts`): a filament that is in the printer gets the slot where it is; the others get an empty slot, and only then one that this plate does not need, with what has to come out. With several lists the next one starts from what the one before has left. A roll that says its line (by its chip, or by the filament that was chosen on the printer) has to be of the same line. One that says only its material counts for the plain one alone ("PLA Basic"), never for PLA Tough+ or Matte. The two have to look the same (the limit for "very close"). The saved file stays as it was: Bambu Studio numbers its filaments in its own way, and the help says to check the slots in its window.
- **On the computer** (`tools/printers.ts`, `tools/mqttListen.ts`): hears the printers and answers the page. It listens only while a page asks, and stops 90 s after.

Not yet: choosing filaments for a figure from what is in the printer; keeping which printer is meant, where there are several of a model: the slot list asks "Which A1?" each time the page is opened anew, and names no slots before.

## Security

- **Who:** off unless `CHARM_PRINTERS` and its two companions are set ([DEPLOYMENT](../DEPLOYMENT.md)). Only the owner's sign-in, at the app's own address, from the app itself, never through Funnel: the same code as for the slicer (`ownerOnly.ts`). **The limit:** the sign-in is a header, and the server listens on the computer itself. Another account or program there could write that header and see what the printers are doing, as with the folder for designs and the slicer. It gets no access code and no way to control a printer. A key for Tailscale was tried and taken out (lead, 2026-12-29): one more step by hand for everybody, against somebody who is on the computer already.
- **What:** `GET /__charm_printers`, nothing else. No request names an address, a printer or a command.
- **It cannot control a printer.** The listener can sign in, subscribe to the reports of the printer and ask once for the full state. There is no other message in it, and no function that takes one. A test holds this.
- **The access code** is in one file on the computer, outside the folder of the app and of any other repository, looked at where it really is, through every link; the server does not start this part otherwise. `npm run printers:add` asks for it there and does not show it. It is in no answer, log or message of an error, and neither are the address and the serial number. Only addresses of a home network are taken.
- **To whom the code is given:** the certificate of the printer has to be made out to its serial number, and be the same as the first time (kept in `<file>.seen.json`). Both are looked at before the code is sent. The first time the code waits until the certificate is saved, and from that moment on no other one is taken, whatever happened next. With two servers on the same file the first one saved counts for both: each locks the file and reads it anew before it writes. Only the owner can have it forgotten, with `npm run printers:add`. When it cannot be saved, the window of the server and the page say so, nothing is read, and it is tried again. **Left:** the first time nobody can tell a printer from a device at home that pretends to be it, so the first connection should be made in a home network one trusts.
- **What counts as a report:** only what comes under the printer's own name for it, after it said yes to the question for its reports, and with a state or a number in it that is known.
- **What a printer says** is not trusted: 512 KB for a message, only known fields are kept, texts are cut and shown as text.
- **What the page calls a printer:** a number made by chance and kept in the file, so that it stays when the file is put in another order. It tells nothing about the printer.
- **On the page:** when the server says no, everything is forgotten, the names too, and an answer that comes late brings nothing back.
- **Not covered:** a program on the owner's computer that can read the owner's files can read the access code too. It opens the view of the printer; with Developer Mode on, it opens everything.

## Next

1. "Open in Bambu Studio" on the computer, with the file that was made; Bambu Connect for a sliced one.
2. The camera picture of the A1. The X2D sends video, which needs a decoder on the computer: a decision for the lead.
3. Sending by ourselves, only with Developer Mode and only if the owner wants it.
