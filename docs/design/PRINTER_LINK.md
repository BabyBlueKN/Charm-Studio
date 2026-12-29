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

Owner, 2026-12-29: "I think printer monitoring should stay under a separate tab". Watching the printers belongs to no design; what to load belongs to the plate and stays on Print.

- **The tab Printers** (`apps/web/src/printers/PrintersTab.tsx`): for each printer its state, how far it is, the time left, layers, the name of the print, faults, temperatures, the camera and what is in every slot. Nothing on it can be pressed.
- **The tab is there only when printers were added.** The app asks the server once when it is opened whether there are any, not the printers themselves. The browser remembers the yes, so that the tab is there also while the computer does not answer. After a no it goes, and one is back where one was. Without printers one line in Settings, "Printer and plate", says how to add them.
- **On Print** one short line, such as "A1: printing, 62 %", leads to the tab. Of several printers it is the one that waits for somebody, then one that prints.
- **On the phone** a line for each printer is on the first page; one tap opens the same page as the tab. It is in the menu too.
- One place asks for the printers (`printers.ts`); the tab, the line and "Load these filaments" all show that.
- **Temperatures:** where the printer names two nozzles, each has its own. Only a printer that says a temperature for its chamber in the newer way shows one, and A1 and P1 never do: they have no thermometer there.
- **On the computer** (`tools/printers.ts`, `tools/mqttListen.ts`): hears the printers and answers the page. It listens only while a page asks, and stops 90 s after.

**Several printers of one model:** the list asks "Which A1?" and names no slots before; what a person said is kept for each, in this browser, under the printer's number and never its name. The choice is kept too, by the same number, so it is known also while the computer at home does not answer. The names are not, so then it can only say "the A1 that you chose last". After a no from the server the choice is forgotten.

## Built: "Load these filaments"

Owner, 2026-12-29: "perform filament matching when building print file and tell me which filaments i need to install". It takes the place of "What goes where" as soon as it is known what is in the printer (`LoadThese.tsx`, `load.ts`, `place.ts`).

- **Matching:** a filament that is in the printer keeps the slot where it is. A roll that says its line (by its chip, or by the filament that was chosen on the printer) has to be of the same line. One that says only its material counts for the plain one alone ("PLA Basic"), never for PLA Tough+ or Matte. The two have to look the same (the limit for "very close"). The others get an empty slot, and only then one whose roll is not needed, with what comes out.
- **Nearly the same:** a loaded roll of the same material up to the limit for "close" is shown beside it, with "a bit darker" and so on. "Use it" prints with that one; only for rolls that the printer names by their number. Never another material, and never by itself.
- **From home or to buy:** as the list of filaments at home says.
- **Several loads:** all orders of up to five different loads are tried, with more always the next that needs least; what a later plate needs comes out last.
- **May run out:** the printer estimates what is left of a roll with a chip, in percent. A full one counts as 1000 g when it does not say how much it holds.
- **Without a connection** the person says what is in each slot (`said.ts`, kept in this browser). A roll with the very name and color that is wanted is there, whatever its material; a slot is "not known" only when nothing was said of it. "I have loaded these" says it of the whole list at once, or of the next one when there are several, and can be undone. A list that had its turn is not asked for again. When another design is opened the Undo goes, and its lists start anew. What the printer says counts for more.
- **The saved file stays as it was.** A project does not say which slot of the AMS a filament comes from: Bambu Studio asks that when the print is sent, and proposes the slots itself.

## Built: the camera picture of the A1

- **On the tab Printers** (`Camera.tsx`): a new picture every two seconds, only while the tab is open and the page is seen. When none comes for a while the old one goes, because it would look like now.
- **On the computer** (`tools/camera.ts`): signs in at port 6000 with the access code, reads one JPEG after another and keeps the newest in memory. It lets go 12 s after the last question. A1, A1 mini, P1P and P1S.
- **Not the X2D:** it sends video (port 322), which needs a decoder such as ffmpeg on the computer, and "LAN Only Liveview" switched on at the printer. Decided by the lead on 2026-12-29: not now.
- If the camera shows another certificate than the printer does, there is no picture. Whether a real A1 shows the same one on both ports was not seen; if it does not, this part has to change before it can work.

## Security

- **Who:** off unless `CHARM_PRINTERS` and its two companions are set ([DEPLOYMENT](../DEPLOYMENT.md)). Only the owner's sign-in, at the app's own address, from the app itself, never through Funnel: the same code as for the slicer (`ownerOnly.ts`). **The limit:** the sign-in is a header, and the server listens on the computer itself. Another account or program there could write that header and see what the printers are doing and what the camera of an A1 sees, as with the folder for designs and the slicer. It gets no access code and no way to control a printer. A key for Tailscale was tried and taken out (lead, 2026-12-29): one more step by hand for everybody, against somebody who is on the computer already.
- **What:** `GET /__charm_printers`, and `/<number>/picture` below it for the camera, nothing else. No request names an address, a printer or a command.
- **It cannot control a printer.** The listener can sign in, subscribe to the reports of the printer and ask once for the full state. There is no other message in it, and no function that takes one. A test holds this.
- **The access code** is in one file on the computer, outside the folder of the app and of any other repository, looked at where it really is, through every link; the server does not start this part otherwise. `npm run printers:add` asks for it there and does not show it. It is in no answer, log or message of an error, and neither are the address and the serial number. Only addresses of a home network are taken.
- **To whom the code is given:** the certificate of the printer has to be made out to its serial number, and be the same as the first time (kept in `<file>.seen.json`). Both are looked at before the code is sent. The first time the code waits until the certificate is saved, and from that moment on no other one is taken, whatever happened next. With two servers on the same file the first one saved counts for both: each locks the file and reads it anew before it writes. Only the owner can have it forgotten, with `npm run printers:add`. When it cannot be saved, the window of the server and the page say so, nothing is read, and it is tried again. **Left:** the first time nobody can tell a printer from a device at home that pretends to be it, so the first connection should be made in a home network one trusts.
- **What counts as a report:** only what comes under the printer's own name for it, after it said yes to the question for its reports, and with a state or a number in it that is known.
- **What a printer says** is not trusted: 512 KB for a message, only known fields are kept, texts are cut and shown as text.
- **The camera picture** can show a home. It goes to the owner only, by the same checks, is never written to the disk and not kept by the browser. The access code goes to the camera only when it shows the very certificate that the printer has shown; nothing but the sign-in is sent to it.
- **What the page calls a printer:** a number made by chance and kept in the file, so that it stays when the file is put in another order. It tells nothing about the printer.
- **On the page:** when the server says no, to the list or to the camera alone, everything is forgotten, the names too, and an answer that comes late brings nothing back.
- **Not covered:** a program on the owner's computer that can read the owner's files can read the access code too. It opens the view of the printer; with Developer Mode on, it opens everything.

## Decided against

- **Every way of sending** (owner, 2026-12-29): the app shows and advises only. Prints are started in Bambu Studio, from away over Remote Desktop. So there is no "Open in Bambu Studio" and no Developer Mode, and both printers stay in Bambu's cloud.
- **The camera of the X2D** for now, see above.
