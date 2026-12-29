# Meinys Kanban

Einfache Kanban-Boards für Obsidian, gespeichert als normale Markdown-Dateien.

## Erstes Gerät einrichten (Computer)

1. ZIP entpacken und den Ordner `meinys-kanban` nach `<dein Vault>/.obsidian/plugins/` kopieren. `.obsidian` ist versteckt: Unter macOS blendest du es im Finder mit Cmd+Shift+Punkt ein. Falls es den Ordner `plugins` noch nicht gibt, einfach anlegen.
2. Obsidian neu starten.
3. Unter Einstellungen > Community-Plugins "Meinys Kanban" aktivieren. Falls Community-Plugins noch gesperrt sind, dort zuerst freischalten.

## Weitere Geräte über Obsidian Sync

1. Auf dem ersten Gerät: Einstellungen > Sync, Abschnitt "Vault configuration sync". Dort diese beiden Schalter einschalten:
   - Active community plugin list
   - Installed community plugin list
2. Warten, bis Sync fertig ist.
3. Auf jedem weiteren Gerät dieselben beiden Schalter einschalten und wieder warten, bis Sync fertig ist.
4. Obsidian dort neu starten. Auf Handy und Tablet die App dafür komplett schließen.
5. Falls das Plugin noch nicht läuft: unter Einstellungen > Community-Plugins aktivieren.

Die Schalter heißen hier wie in der englischen Oberfläche, auf Deutsch sind sie entsprechend übersetzt. Sie gelten für alle Community-Plugins, nicht nur für dieses.

## Bedienung

| Aktion | So geht's |
| --- | --- |
| Neues Board | Kanban-Icon links, Befehlspalette ("Create new board") oder Rechtsklick auf einen Ordner |
| Board umbenennen | wie jede andere Notiz |
| Neue Karte | "+ Card" unter der Spalte |
| Karte bearbeiten | Karte anklicken |
| Speichern | Enter, auf dem Handy "Done" |
| Neue Zeile | Shift+Enter, auf dem Handy Enter |
| Abbrechen | Esc |
| Karte verschieben | ziehen (auf dem Handy vorher kurz halten) oder über das Drei-Punkte-Menü |
| Checkbox, Löschen | Drei-Punkte-Menü der Karte |
| Spalte umbenennen, verschieben, löschen | Drei-Punkte-Menü der Spalte, Verschieben auch per Ziehen am Titel |
| Als Markdown ansehen | Datei-Icon oben rechts, zurück über den Befehl "Toggle between board and Markdown" |

In Karten funktioniert normales Markdown, auch Links wie `[[Notiz]]`.

Bearbeite dasselbe Board möglichst nicht offline auf zwei Geräten gleichzeitig. Sonst muss Sync die Änderungen zusammenführen, und das Ergebnis kann durcheinander geraten.

## Dateiformat

Jede Notiz mit `kanban: true` im Frontmatter öffnet sich als Board:

```markdown
---
kanban: true
---

## Offen

- Eine Karte
- [ ] Eine Karte mit Checkbox

## Erledigt
```

`##` ist eine Spalte, ein Listenpunkt eine Karte. Ohne das Plugin bleiben die Dateien ganz normal lesbar.

## Update installieren

`main.js`, `manifest.json` und `styles.css` auf einem Gerät im Plugin-Ordner ersetzen und Obsidian neu starten. Sync verteilt sie an die anderen Geräte, dort danach ebenfalls neu starten.

## Entwicklung

Voraussetzung ist Node.js.

```sh
npm install
npm test
npm run lint
npm run build
```

Der Build erzeugt `main.js`. Der Quellcode liegt in `src/`.
