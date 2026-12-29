## Changelog

### A tab for the printers at home

- **Printers** is a tab of its own: every printer with its state, how far it is, the time left, layers, temperatures, the camera (A1 and P1) and what is in the AMS. It needs no open design. It only shows: nothing on it can start, stop or change a print.
- The tab is there only when printers were added; otherwise one line in Settings, "Printer and plate", says how. On the phone the printers are one tap away, on the first page and in the menu.
- Print keeps "Load these filaments" and one short line, such as "A1: printing, 62 %", that opens the tab.

## Test results

### The tab Printers, 2026-12-29

- Browser: `apps/web/e2e/printer-link.spec.ts` (3): the tab by keyboard, both themes, axe, the bar at the top at three widths, a fault, a computer that does not answer, a no from the server, Settings, and the phone at 390 and 320 px. Unit tests: temperatures of one and of two nozzles, which printer the short line names, when the tab is there.
- Found by these tests and fixed: with one tab more the bar at the top was 32 px too wide until the window changed its size.
- Made-up printers only. No real printer was tried; that an X2D says its temperatures in this way is known only from an open project that reads the same messages.
