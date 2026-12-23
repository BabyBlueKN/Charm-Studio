## Changelog

### 2026-12-23 Slicing on the owner's computer, for the layers (W-65, second slice)

- **Off by default, and no page uses it yet.** The owner's server can slice a project with the installed Bambu Studio in the background and hand the page each plate. It is switched on with three settings ([DEPLOYMENT.md](docs/DEPLOYMENT.md)), which waits for the lead's security review.
- **Only the owner, from the app itself,** by the same code as the folder for designs (`tools/ownerOnly.ts`). Nothing in a request names a file, a program, a printer or an option.
- **The project is opened first** and written anew: only files, elements and settings that our own export writes. What starts programs, loads a file or sends something is refused; the list is in [PRINT_WORKSPACE.md](docs/design/PRINT_WORKSPACE.md).
- **One job, one waiting, 10 minutes;** then the program and all it started are stopped, and its folder is deleted, also after a crash.
- **`apps/web/src/printing/sliceClient.ts`** asks for it and reads the G-code in a worker. Nothing is sent to a printer.

## Test results

### 2026-12-23 W-65 slicing through the server (branch `claude/slicer-host`)

Windows, Bambu Studio 02.09.02.65, a computer that was fully busy with other work. Self-review; for the independent one see the last point. Nothing was printed or sent to a printer.

- `tools/slicer.test.ts`: 30 tests (4 from the security review) with a stand-in for the program. `tools/designFolder.test.ts` and `tools/host.test.ts` unchanged and passed. `sliceClient.test.ts`: 6 with made-up answers.
- `tools/bambu/slicer-host-check.ts`, the real server, Bambu Studio and Chrome: a cookie set and three made-up figures in two print orders came back with the slicer's own number of layers, in 15.5 to 19.7 s; the page was held up 0.12 s at most.
- The same check, what must not work: wrong origin, sign-in, address or site, Funnel: 403. A picture, a path in a name, a profile with a path: not a project. 450 MB in 0.8 MB: too big, after 0.3 s. `post_process`: starts programs. Three at once: the third is told busy. Stopped in the middle, and the server ended while slicing: no program left, and no folder after the next start. No Bambu Studio: said so.
- With Bambu Studio's window open: both worked, and no file of its settings was written. A program left over from a crash was stopped at the next start, the window was not.
- NOT RUN: real Tailscale (the check writes its headers itself), a phone, a real Bambu Studio that hangs (the stand-in did), a project near the limits of size. Whether Bambu Studio reads the owner's settings is not proven.
- Independent security review of slicing (W-65), before it is switched on. Found and put right, each with a test: a project of 0.4 MB with settings in endless brackets took 18 GB of memory and was not stopped by the time limit; layers of a millionth of a millimetre took over 5 GB in the slicer without a limit; "nan" as the height of a layer made Bambu Studio crash; a hostile sliced file could give the page infinite numbers, hold up its reader for minutes or fill its memory.
