# DynaTools

Alle Apps in einer: Rewind, GlassDrop, GlassLink und Jarvis.

**[DynaTools herunterladen](https://github.com/DynaTheReal/Glass-Suite/releases/latest/download/DynaTools-Setup.exe)**

DynaTools holt sich neue Versionen selbst von hier, und zwar nur die App, die wirklich neu ist.

## Eine App updaten (für Claude, aus jedem Chat)

Der Code jeder App liegt in `apps/<id>`. Derselbe Code läuft einzeln und in DynaTools.

1. Änderung in `dynatools/apps/<id>/` machen (`rewind`, `glassdrop`, `glasslink`, `jarvis`). DynaTools selbst liegt in `dynatools/core/`.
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

## Einrichtung und Download-Knöpfe

- Auf einem neuen PC kommt zuerst die Einrichtung (`welcome()` in `core/ui.js`): Apps auswählen, dann nur die erste App einrichten. Die anderen starten erst beim Klick auf ihr Icon. Wer DynaTools schon hat, sieht das nicht.
- Eine App darf vor ihrer eigenen Einrichtung nichts tun: keine Tasten, keine Aufnahme, keine Verbindung (`live()` in Rewind und Jarvis).
- Das Setup liest seinen Dateinamen: `DynaTools-Setup-Rewind.exe` startet mit `--from=rewind`, Rewind ist dann vorausgewählt. Genauso `-Jarvis`, `-GlassDrop`, `-GlassLink`. Es ist immer dieselbe Datei, nur anders benannt.
- Das Setup liegt immer in der neuesten Veröffentlichung (Tag = Version, z. B. `1.8.0`). Alle Links nutzen `releases/latest`.

## Jarvis

- Stimme und Offline-Sprache (`bin/voice`, `bin/whisper`, zusammen 142 MB) stecken nur im Setup, nicht im Paket und nicht hier im Repo. Pfad in DynaTools: `DYNA.base + '/bin'`. Quellen: k2-fsa/sherpa-onnx, Release `tts-models`, `sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2`, und ggml-org/whisper.cpp v1.8.4, `whisper-bin-x64.zip`.
- In DynaTools koffi 3, einzeln koffi 2. `src/win32.js` und `src/hook.js` müssen mit beiden gehen.
- Der blaue Look bleibt auch in DynaTools.
- `src/rezepte.json` sind die echten Minecraft-Rezepte (26.4.1, aus misode/mcmeta). Bei einer neuen Minecraft-Version neu erzeugen. Rezepte nie von der KI ausdenken lassen.
- `src/minecraft.js`: Befehle in den Chat. Abgeschickt wird nur, wenn er es sagt oder etwas tun lassen will ("bring mich ins End"). Befehle, die aus dem Internet stammen, werden nur eingefügt.
- `src/gedaechtnis.js`: Merken ohne Doppelte. Eine Frage wird nie gespeichert. Jarvis antwortet immer, "(Nicht für mich)" gibt es nicht mehr.
- In Spielen mit Anti-Cheat zeigt Jarvis nichts auf dem Bildschirm (`point`).
- `src/claude.js`: schwere Aufgaben über das unveränderte Claude Code, in dem der Nutzer selbst angemeldet ist (`claude -p`, eigener MCP-Anschluss auf 127.0.0.1). Standard ist aus, einschalten kann es jeder mit eigenem Konto. nie Anmeldedaten oder Codes lesen. Der Knopf „Claude einrichten“ lädt nur das offizielle Claude Code und startet dessen eigene Anmeldung im Browser. Regeln für Apps, die Claude Code nutzen: Programm nie verändern, keine Anmeldeart sperren, jeder nutzt sein eigenes Konto, kein Claude-Logo (https://code.claude.com/docs/en/legal-and-compliance).
- `src/bau.js` baut in Minecraft: Formen werden zu einer `.mcfunction` im Datenpaket `jarvis` der offenen Einzelspieler-Welt. `src/bloecke.json` ist die Blockliste für 26.4.1 (misode/mcmeta, Zweig `summary`), bei neuen Versionen neu erzeugen.
- `src/modell.js` und `src/modell/` bauen 3D-Modelle (manifold-3d, Apache 2.0, liegt bei) und öffnen sie in Bambu Studio. `src/rechnen.js` rechnet ohne KI.
- In Antworten ist `**fett**` die eigentliche Antwort und wird blau gezeigt.

Jarvis 1.5.0, Minecraft: `spiel.js` spielt von Hand (Position über F3+C, Blöcke und Inventar aus der Welt nach kurzem Pausieren, `welt.js`). Welt offen = `session.lock` ist gesperrt, nicht über das Log prüfen. Auf Servern steuert er absichtlich nicht. „Mit Command“ nimmt sofort `/place template` oder `/place structure`.

Jarvis 1.6.0: `widgets.js` + `ui/widget.html` sind Anzeigen, die auf dem Monitor bleiben (Timer, Zähler, Stoppuhr, Uhr, Notiz, freie HTML-Ansicht in einem abgeschotteten iframe). Gespeichert in `widgets.json`. `claude.js`: `art()` entscheidet, ob Claude den PC steuert, `folge()` hängt Nachsätze wie „mach das nochmal“ an den letzten Auftrag. Lange Befehle dürfen nie als reine Frage zu Claude gehen, sonst fehlen ihm die Maus-Werkzeuge.

Jarvis 1.6.1: Ist Claude an, macht Claude alles, was nicht sofort ohne KI geht: ausdrücklich („nimm Claude“, „mit der Maus“), wenn die Gratis-KI ablehnt (`NEINS` in `agent.js`) und wenn deren Limit voll ist. Ein neuer Auftrag ersetzt den laufenden (`abbruch()`). Brettspiele: Werkzeuge `brett` und `zug`, nur gegen Bots.

Jarvis 1.7.0: `limit.js` fragt Claude Code nach dem verbrauchten Limit (Kontrollanfrage `get_usage`, kostet keine Nachricht, von Anthropic noch als experimentell markiert). Stufen: alles, schwer, wenig, selten, voll. Kommt keine Angabe, gilt „schwer“. In Stufe „alles“ bekommt Claude über MCP alle Jarvis-Werkzeuge (`art` = `alles`).

Jarvis 1.8.0: `auftrag.js` + `ui/auftrag.html` sind das Schritte-Menü. Es öffnet sich bei großen Aufträgen auf einem freien Monitor (nie dort, wo Claude klickt) und ist in Screenshots unsichtbar. Claude meldet seinen Plan mit dem Werkzeug `schritte`.
Kern 1.3.1: Die Aufgabe „DynaTools Autostart“ wird per XML angelegt (Priorität 4, ohne Zeitlimit, auch im Akkubetrieb). Ohne XML nimmt Windows Priorität 7, dann startet und läuft alles langsam. Beim PC-Start kommt Jarvis zuerst, die anderen Apps kurz danach.

Setup: packt mit zlib in unter einer Minute (`pack.sh dyna`). Nach jedem Update sofort neu bauen und in seinen Dokumente-Ordner legen, nicht erst auf Nachfrage.

Jarvis 1.9.0: `mods.js` holt Trend-Mods von Modrinth und baut Prism-Instanzen direkt (Dateien nur von modrinth.com, sha512 geprüft, kein PowerShell, kein Klicken). Löscht der Virenschutz eine Datei, wird das gemeldet und nie umgangen. `ablauf` macht mehrere Handgriffe in einem Aufruf, `ruhe()` wartet nur, bis der Bildschirm stillsteht. Fragen kommen nur bei Wichtigem und werden vorgelesen. Das Schritte-Menü schließt bei Stopp sofort und lässt sich immer wegklicken.

Kern 1.4.0: sucht auch im Hintergrund nach Updates (alle 15 Minuten, bei offenem Fenster alle 30 Sekunden) und wechselt dort nur, wenn Maus und Tastatur kurz Pause haben (`pause()`: Apps 20 s, Kern 120 s). In den Einstellungen gibt es dafür einen Schalter.
Jarvis 1.10.0: Schalter „Alle Keys dürfen den PC steuern“ (`keysPc`, von Haus aus aus). `mitKeys()` in `claude.js` steuert mit Gemini, Groq oder OpenRouter, Koordinaten 0 bis 1000, ohne PowerShell. Claude hat Vorrang, die Keys springen ein, wenn Claude aus oder das Limit voll ist.
Jarvis 1.11.0: Schalter „Ohne Nachfragen“ (`ohneFragen`, von Haus aus aus). `confirm()` erlaubt dann alles sofort und schreibt es ins Protokoll. Die Verbotsliste in `guard.js` gilt weiter, und Fragen zum 3D-Druck kommen weiterhin.
Kern 1.4.1: Antwortet eine App auf „gerade benutzt?“ nicht, zählt sie nach 4 Sekunden als frei. Vorher blieb das Update dann für immer hängen, obwohl es schon geladen war (Hilfe bei 1.4.0 und älter: DynaTools ganz beenden und neu öffnen). „Jetzt installieren“ überspringt das Warten.

Kern 1.5.0: Feedback in den Einstellungen (`core/feedback.js`). Der Text wird mit `postfach.pub` verschlüsselt und über ntfy.sh geschickt, bis das Postfach den Empfang unterschrieben bestätigt. Das Postfach erscheint nur auf dem PC mit dem passenden `postfach.key`. Der private Schlüssel gehört NIE in dieses Repo. `postfach.pub` nicht austauschen, sonst liest der alte Schlüssel nichts mehr.
Jarvis 1.12.0: unsicher Gehörtes wird mit einer zweiten Erkennung geprüft statt verworfen. Kleine KIs bekommen nur passende Werkzeuge (`waehle()`, Groq erlaubt kostenlos 8000 Tokens pro Minute), schwere Fragen gehen an die besseren Modelle mit mehr Denkzeit (`denk`).
Jarvis 1.13.0: Hinhören mit NVIDIA-Karte (`gpuLaden()` in `stt.js`, offizielles whisper.cpp v1.8.4 CUDA, sha256 geprüft, 457 MB auf Knopfdruck). Ist sie da, hört sie zuerst, sonst Groq, Gemini, dann CPU (mit kleinerem `audio_ctx`). `zeigen` und `point` arbeiten in dem Fenster, das er nennt (`holVor()`). Bildschirmfotos gehen sofort auf.
Kern 1.5.1: Der Postfach-Schlüssel wird auch im laufenden Betrieb gefunden, sobald die Einstellungen offen sind.

## Teilen zwischen den Apps (Kern 1.6.0)

- In `dyna.json` steht unter `share`, welche Dateiendungen eine App annimmt und wie der Menüpunkt heißt (`live: true` = nur wenn gerade möglich, z.B. Freund verbunden).
- Im Modul: `DYNA.nimm(dateien => …, kann?)` nimmt an, `DYNA.ziele([datei])` listet die Ziele, `DYNA.teile(id, [datei])` schickt, `DYNA.kopiere([datei])` legt sie wie Strg+C in die Zwischenablage (`core/datei.js`, ohne PowerShell). Ohne DynaTools gibt es das alles nicht, die Apps müssen auch dann laufen.

Rewind 1.9.0: `ruhig()` in `ui/app.js` lässt beim Ziehen am Balken nur einen Sprung zur Zeit zu und stößt ein stehendes Bild neu an (steht als `[player]` in Rewind-Diagnose.txt). `videoWeg()` schließt alte Videos wirklich. Der Kern schaltet Video-Ebenen (MPO) ab.
- **Jarvis 1.15.0:** „Hey Jarvis“ (`wach.js`, Modell in `src/kws`), Blatt-Fenster für PDF/Grafik/Foto (`blatt.js`, `doku.js`), Lernhilfe, PC-Doktor, Wächter, Plan für kleine KIs.
- **Kern 1.7.0, neues Setup:** `show/` läuft während der Installation (`DynaTools.exe --setup-show=<ordner>`, liest `p.txt`), `build/teile.js` teilt die Dateien auf. Das Grundgerüst aktualisiert sich selbst: `basis.json` {nr,url,size,sha256} anlegen, wenn `base` in package.json steigt (Setup vorher als Release hochladen).
- **Jarvis 1.16.0, Handy:** `handy.js` + `ui/funk.html` (Verbindung, WebRTC-Bildschirm), `lib/kern.js` (Verschlüsselung, auf beiden Seiten gleich), `push.js` (Web Push direkt vom PC). Handy-Seite: `handy/src.html`, bauen mit `python3 handy/bau.py <Repo DynaTools>` und nochmal nach `<Repo DynaTools>/jarvis`, bei jeder Änderung `V` erhöhen.
- **Jarvis 1.16.1:** PC-Doktor misst ohne PowerShell (`messen()` in `doktor.js`, jede Messung einzeln). `wach.js` merkt sich den Ton, bis der Zuhörer geladen ist. Grafikkarte läuft vor dem ersten Hören warm (`einlaufen` in `stt.js`). Einstellungen in Reitern.
- **Kern 1.8.0:** Update-Fenster (`core/pop.html`) mit Neuerungen aus dem Feld `neu` in `dyna.json`/`core.json` (`[{v,l:[…]}]`, neueste zuerst, bei JEDEM Update eintragen). Braucht es ein neues Setup: `base`+1, `baseV`, `baseNeu` in package.json, dann Setup als Release mit Tag = Version hochladen. Alle Apps holen es sich vom neuesten Release. Release-Link immer mit neuem Tag: `releases/new?tag=1.8.0&title=DynaTools%201.8.0`.
- Jarvis To-do-Liste: Anzeige `todo` in `widgets.js`, Inhalt kommt immer aus `S.todos`. Sätze dazu laufen ohne KI (`todoPlan` in `local.js`). GlassLink schreibt Verbindungsdaten nach `glasslink.log` und passt die Bildgröße in `engine.js` (`messen`) an.
- Admin-Bereich: `core/nutzer.js`. DynaTools zählt anonym mit: zufällige Nummer, ob es läuft, Versionen, welche Apps an sind. Kein Name, keine PC-Daten. In den Einstellungen abschaltbar, einen Namen gibt es nur freiwillig. Ohne neue Zustimmung nie mehr als das schicken. Lesen kann es nur, wer den Postfach-Schlüssel hat.
- Jarvis-Stimme nie unter 4 Schritten (`tts-child.js`), sonst undeutlich. Langsame PCs nutzen die Windows-Stimme (`voice.js`, `lahm`).
- Kein PowerShell in Jarvis (Norton schlägt sonst an): Windows direkt über `win32.js`, `windows.js`, `shell-child.js`. Nur wer es in den Einstellungen anmacht (`cfg.ps`), bekommt das Werkzeug. Dateien ziehen oder markieren: `griff.js`. GlassLink schickt Dateien auch ohne offene Verbindung (`anFreund`).
- Rewind Freunde: `src/freunde.js`, `ui/freunde.js`, Regeln in `apps/rewind/firestore.rules` (müssen in der Firebase-Konsole stehen). Freunde sehen nur Clips mit `sharedAt` > 0. Jarvis und GlassLink reden über `DYNA.dienst` und `DYNA.frag` miteinander.
- Jarvis 1.20.0: schaut selbst auf den Bildschirm („diesen“, „hier“), Minecraft: Block setzen und Tiere, Hörfehler beibringen
- Jarvis 1.21.0: Handy-App 2.0 (Quelle `apps/jarvis/handy`, Seite im Repo DynaTools), Stimme vom PC aufs Handy, Aufträge fliegen in den PC
- Rewind 1.10.1: Freundschaftsanfragen alle 30 s aus dem Hauptprozess (`horche`), Mitteilung als F8-Popup, neue Profil-Seite
- Jarvis 1.21.1: Handy-App 2.1, Schnelltasten (`kurz`)
- Jarvis 1.22.0: Spotify (`src/spotify.js`, PKCE, nie im Vordergrund), Handy-App 3.0 (Ebenen, `Kern.Direkt`), Stimme läuft beim Schreiben mit
- Jarvis 1.22.1: „Gib ein …“ tippt den Satz ins aktuelle Feld (`src/diktat.js`), Mikro gibt sich nach einer Sperre selbst frei
- Jarvis 1.22.2: PC steuern schneller (direktes Bild von einem Monitor, „schnell“ nimmt Haiku und bündelt Klicks), Handy-App 3.1.0
- Jarvis 1.23.0: nur noch ein Jarvis (fliegt aus „Neuer Chat“ ins Handy), Mitteilungs-Dienst bei Cloudflare (`src/wolke.js`), Handy-App 3.2.0
- Jarvis 1.23.1: Minecraft baut immer selbst, prüft und repariert fehlende Blöcke, öffnet keinen Launcher mehr, wenn das Spiel läuft
- Jarvis 1.24.0: Pause mit „weiter“ bei Anmeldungen, Cloudflare-Schlüssel wird richtig aus der Zwischenablage gelesen und auf Wunsch selbst geholt
- Jarvis 1.24.1: „Benachrichtige mich“ am PC und Handy, Handy-App 3.3.0 fragt direkt nach der Erlaubnis
- Jarvis 1.25.0: „Warte … und mach dann …“ (`src/spaeter.js`), weiß, was er kann, Handy-App 3.4.0 mit neuer Fortschrittsleiste
- 2026-12-31: Jarvis 1.26.0 erkennt Horizon als Minecraft, startet aus der Taskleiste, baut Häuser selbst, Claude-Grenze einstellbar
- 2026-12-31: Jarvis 1.27.0 kann ChatGPT über das eigene Konto nutzen (offizielles Codex, app-server, ohne API-Key), Minecraft-Start und Warten verbessert, Schritte-Fenster verschiebbar, Handy-App 3.5.0
- 2026-12-31: Jarvis 1.28.0, „Welche KI zuerst“ mit Claude und ChatGPT
- 2026-12-31: Jarvis 1.29.0, Einstellungen neu gestaltet, „API-Key hinzufügen“ mit Auswahl und Sternen
- 2026-12-31: Jarvis 1.30.0, Reihenfolge der KIs zum Ziehen, Logos, Limits, neue Bewertung
- 2026-12-31: Jarvis 1.30.1, Preise und Reihenfolge bei „KI hinzufügen“
**Jarvis 1.31.0**: Use Public API Key (not recommended) für alle ohne eigenen Key
**Jarvis 1.32.0**: To-do-Liste schreibt live, Chats per Rechtsklick umbenennen oder löschen, Public API Key ohne Einrichtung
**Jarvis 1.33.0**: Vormachen (einmal zeigen, danach macht Jarvis es selbst) und er bleibt beim Thema
**Jarvis 1.33.1**: Beim Dazwischenreden bleibt der Auftrag erhalten (`thema.js`, `sichern()` in `agent.js`)
**Jarvis 1.34.0**: `mcsofort.js` = Minecraft-Befehle ohne KI (Dimensionen, Zeit, Wetter, Gegenstände, Effekte …), Antworten so kurz wie möglich
**Jarvis 1.34.1**: einfacher Teleport ohne spreadplayers, `sperre.js` = Tasten-Schloss nur beim Eintippen (nie beim Bauen), Spiel-Protokoll wird nach jedem Befehl geprüft
**Jarvis 1.35.0**: `ui/haus3d.js` = Bauplan als drehbares 3D-Haus im Schritte-Menü, `bauplan.js` = Live-Änderungen (Material sofort, Rest plant die KI um), `bau.js` baut danach nur den Unterschied, Live-Leiste unten in `auftrag.html` (F10)
**Jarvis 1.36.0**: `fort.js` = „Weiter“ macht jeden unterbrochenen Auftrag genau dort weiter (Claude-Sitzung, ChatGPT-Faden, Bau Block für Block), `bausteine.js` = fertige Burg, Tempel, Haus …, alles Reingesagte beim Bauen ist eine Live-Änderung, „Hey Jarvis“ wird am Satz nachgeprüft, Limits animiert
**Kern 1.9.4**: `lokal()` in `core.js` = Apps, die nur im Ordner `%APPDATA%\DynaTools\apps` liegen, laufen nach dem Ablegen einer neuen Version sofort, ohne Neustart; eine App, die beim Start abstürzt, wird nicht mehr endlos neu gestartet
**Kern 1.9.5, Jarvis 1.37.0**: versteckte Fenster dürfen eine eigene Sitzung haben (`partition` in `shim.js`); `mailcode.js` = „Paste den Code rein“ holt einen Code über den Dienst `code` einer Mail-App, falls es eine gibt; Jarvis bietet den Dienst `spiel` an
**DynaMail 0.3.0 (Beta), Kern 1.9.6, Jarvis 1.38.0**: `apps/mail` = GMX und Gmail über IMAP, Outlook über die angemeldete Outlook-Seite im Hintergrund; `"beta": true` in `dyna.json` = App kommt unter `beta` ins Manifest, liegt still bereit, in den Einstellungen leuchtet ein Punkt, erst der Schalter bringt sie in die Leiste; `mails.js` in Jarvis = ansagen, vorlesen, schreiben (immer mit Nachfrage); Jarvis baut nie heimlich etwas anderes und reißt nichts ungefragt ab
**Jarvis 1.39.0, Kern 1.9.7**: `schach.js` = eigene Schachregeln, Rechner und Brett-Erkennung aus dem Bildschirmfoto, Werkzeug `schach` nur gegen Bots; „Spiel weiter“ meint die laufende Partie statt Spotify
**Jarvis 1.39.1, Kern 1.9.8**: Handy-App liegt jetzt auf https://dynathereal.github.io/DynaTools/, die Download-Seite auf https://dynathereal.github.io/DynaTools/Download/ (beides Repo `DynaTools`); `/DynaTools/jarvis/` bleibt als Kopie für schon verbundene Handys
**Jarvis 1.40.0, Kern 1.9.9**: Werkzeug `website` (`seite.js`) sucht die offizielle Seite, kennt das GitHub-Original statt der Kopien und trägt sie auf Wunsch in den offenen Tab ein; `behauptet()` in `claude.js` = behauptet eine KI Erledigtes ohne erfolgreichen Handgriff, gibt es einen zweiten Versuch und danach eine ehrliche Antwort; Allerweltsnamen wie Explorer oder Editor passen nur noch, wenn jedes Wort passt
**Jarvis 1.40.1**: behebt „o is not defined“ bei jeder Frage an ChatGPT. `build/pruef.sh` sucht ab jetzt vor jedem Veröffentlichen nach unbekannten Namen
**Jarvis 1.41.0, Kern 1.10.0**: `monitor.js` liest den gewünschten Bildschirm aus jeder Formulierung; `bleib()` in `tools.js` prüft nach dem Öffnen dreimal, ob das Fenster noch dort ist; `phys()` liefert jetzt w und h (vorher war die Größe beim Verschieben keine Zahl)
**DynaMail 0.4.0, Jarvis 1.41.1, Kern 1.11.0**: Outlook meldet sich über einen Beobachter auf der Seite (`WACHE` in `netz.js`), IMAP lauscht dauerhaft; `einfuegen.js` erkennt das Einfügen eines kopierten Codes (nur Strg+V und Umschalt+Einfg); Mitteilungen in `main.js` (`neueMail`), dafür trägt der Kern Name und Bild bei Windows ein; Gold = `data-dt=black` mit `data-dc=gold`, Farben in `theme.css`
- **DynaTools 1.12.0, Jarvis 1.42.0, DynaMail 0.5.0:** PC-Doktor mit Reitern (`tuning.js` Einstellungen/Autostart/Aufräumen mit Rückgängig, `deinstall.js` Uninstaller, `reg.js` Registrierung und Windows direkt per koffi, ohne PowerShell, Oberfläche `ui/doktor.js`). DynaMail: jedes Outlook-Konto hat eine eigene Partition (`wp` in `konten.json`, das erste behält die alte).
- **DynaTools 1.12.1, Jarvis 1.42.1:** Reiter „Schneller“ ohne Schalter, nur offene Punkte mit Knopf, Rückgängig unten zum Aufklappen.
