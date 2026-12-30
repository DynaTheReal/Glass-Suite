# DynaTools

Alle Apps in einer: Rewind, GlassDrop und GlassLink.

DynaTools holt sich neue Versionen selbst von hier, und zwar nur die App, die wirklich neu ist.

## Eine App updaten (für Claude, aus jedem Chat)

Der Code jeder App liegt in `apps/<id>`. Derselbe Code läuft einzeln und in DynaTools.

1. Änderung in `dynatools/apps/<id>/` machen (`rewind`, `glassdrop`, `glasslink`). DynaTools selbst liegt in `dynatools/core/`.
2. Version erhöhen: in `dyna.json` **und** `package.json` der App (bei DynaTools in `core/core.json`).
3. `node dynatools/publish.js` ausführen. Es baut nur Pakete, deren Version neu ist, und trägt sie in `packages/manifest.json` ein.
4. Alles committen und auf `main` pushen. Fertig: DynaTools sucht alle 30 Sekunden, solange das Fenster offen ist, sonst sofort beim Öffnen. Es lädt und wechselt von allein, wartet aber, solange die App gerade gebraucht wird (`DYNA.busy`).
5. Die einzelne App bekommt zusätzlich ihren eigenen Installer mit demselben Code.

Wichtig:

- `DYNA` gibt es nur in DynaTools (`typeof DYNA !== 'undefined'`). Dort: kein eigener Autostart, keine eigenen Updates, kein Deinstallieren.
- `hub.css` gilt nur in DynaTools (Glas-Stil, eigener Rahmen weg).
- Das Design gilt für alle Apps und kommt aus den DynaTools-Einstellungen: `html[data-dt]` ist `black`, `claude`, `glass` (hell) oder `dglass` (dunkel). Zusätzliche Designs stehen in `core/designs.json` (alle fertigen Vorlagen in `build/designs-all.json`) und setzen `data-ds`, die Akzentfarbe ist `rgb(var(--dt))`. Jede App braucht dafür Regeln in ihrer `hub.css`.
- `dyna.js` in den einzelnen Apps zeigt die Umzugs-Seite. Ohne DynaTools tut die Datei nichts, und das muss so bleiben.
- Pakete enthalten kein `node_modules`. Braucht eine App ein neues npm-Paket oder eine andere Laufzeit, ist ein neues DynaTools-Setup nötig: `base` in `package.json` und `needs` in `dyna.json` erhöhen.
- In DynaTools läuft Electron 45 mit koffi 3. koffi 2 stürzt dort ab. Das einzelne Rewind nutzt Electron 33 mit koffi 2, der Code in `src/win.js` muss mit beiden gehen.
- Neue App: Ordner in `apps/` mit `dyna.json` anlegen, dann veröffentlichen. Sie taucht links in DynaTools auf.
