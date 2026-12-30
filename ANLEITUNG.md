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
| Neues Board | Kanban-Icon links, Befehlspalette ("Neues Board erstellen") oder Rechtsklick auf einen Ordner |
| Board umbenennen | wie jede andere Notiz |
| Neue Karte | "+ Karte" unter der Spalte |
| Karte bearbeiten | Karte anklicken |
| Speichern | Enter, auf dem Handy "Fertig" |
| Neue Zeile | Shift+Enter, auf dem Handy Enter |
| Abbrechen | Esc |
| Karte verschieben | ziehen (auf dem Handy vorher kurz halten) oder über das Drei-Punkte-Menü |
| Löschen | Drei-Punkte-Menü der Karte |
| Rückgängig machen | Strg+Z, oder nach dem Löschen und Archivieren der Knopf im Hinweis oben rechts |
| Wiederherstellen | Strg+Umschalt+Z oder Strg+Y. Beides steht auch im Drei-Punkte-Menü des Tabs |
| Archivieren | Drei-Punkte-Menü der Karte, oder alle auf einmal über das Menü der Spalte |
| Archiv ansehen | Drei-Punkte-Menü einer Spalte > Archiv anzeigen. Von dort lassen sich Karten zurückziehen |
| Priorität | Drei-Punkte-Menü der Karte > Priorität |
| Teilaufgaben | Drei-Punkte-Menü der Karte > Teilaufgabe hinzufügen, Enter legt gleich die nächste an |
| Teilaufgabe ändern | anklicken zum Bearbeiten, Kreuz zum Löschen. Umsortieren geht über das Bearbeiten der ganzen Karte |
| Tags | Drei-Punkte-Menü der Karte > Tags, mehrere sind möglich |
| Tag hervorheben | auf den Tag in einer Karte klicken, nochmal klicken hebt es auf |
| Sortieren | Drei-Punkte-Menü der Spalte, nach Priorität oder Tag |
| Farbe einer Spalte | Drei-Punkte-Menü der Spalte > Farbe |
| Spalte umbenennen, verschieben, löschen | Drei-Punkte-Menü der Spalte, Verschieben auch per Ziehen am Titel |
| Als Markdown ansehen | Datei-Icon oben rechts, zurück über den Befehl "Zwischen Board und Markdown wechseln" |

Das Plugin nutzt die Sprache von Obsidian: Deutsch, sonst Englisch.

In Karten funktioniert normales Markdown, auch Links wie `[[Notiz]]`. Nach `[[` schlägt das Plugin passende Notizen vor.

Rückgängig machen geht, solange das Board offen ist. Ändert sich die Datei von außen, zum Beispiel durch Sync, beginnt es von vorn.

Bearbeite dasselbe Board möglichst nicht offline auf zwei Geräten gleichzeitig. Sonst muss Sync die Änderungen zusammenführen, und das Ergebnis kann durcheinander geraten.

## Einstellungen

Unter Einstellungen > Meinys Kanban legst du fest, mit welchen Spalten neue Boards starten: Name, Farbe und Reihenfolge. Vorhandene Boards ändern sich nicht. Voreingestellt sind "Offen" (orange), "In Arbeit" (gelb) und "Erledigt" (grün).

## Boards in anderen Notizen

Beide Varianten lassen sich direkt in der Notiz bearbeiten:

- **Vorhandenes Board einbetten:** `![[Kanban]]`. Änderungen landen in der Board-Datei.
- **Board direkt in der Notiz:** Befehl "Board in Notiz einfügen" oder von Hand einen Codeblock mit der Sprache `kanban` anlegen. Ein leerer Block startet mit den Spalten aus den Einstellungen.

````markdown
```kanban
## Offen %%orange%%

- Eine Karte

## Erledigt %%green%%
```
````

Karten lassen sich nur innerhalb eines Boards ziehen, nicht von einem Board ins andere.

## Dateiformat

Jede Notiz mit `kanban: true` im Frontmatter öffnet sich als Board:

```markdown
---
kanban: true
---

## Offen

- Eine Karte
- [ ] Eine Karte mit Checkbox
- Eine wichtige Karte ⏫ #arbeit
	- [ ] Eine Teilaufgabe

## Erledigt
```

`##` ist eine Spalte, ein Listenpunkt eine Karte. Priorität (⏫ hoch, ⏺️ mittel, 🔽 niedrig) und Tags (`#tag`) stehen am Ende der ersten Zeile, du kannst sie also auch einfach mittippen. Die Farbe einer Spalte steht als Kommentar hinter dem Titel, zum Beispiel `## Offen %%orange%%`, und ist in der Leseansicht unsichtbar. Möglich sind `red`, `orange`, `yellow`, `green`, `cyan`, `blue`, `purple`, `pink`, `brown`, `gray`, `white`, `black`. Archivierte Karten stehen im letzten Abschnitt, dessen Titel auf `%%archive%%` endet. Ohne das Plugin bleiben die Dateien ganz normal lesbar.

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
