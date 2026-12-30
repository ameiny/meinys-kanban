# Meinys Kanban

Simple Kanban boards for [Obsidian](https://obsidian.md), stored as plain Markdown files. Works on desktop and mobile.

- Add, edit, rename and delete columns and cards
- Drag and drop cards and columns, with touch support
- Markdown in cards, including `[[links]]`, nested lists and checkboxes
- Subtasks with progress on every card
- Priorities and tags for cards, colors for columns
- Undo and redo, and an archive for finished cards
- Link suggestions while typing `[[`
- Use boards inside other notes, fully editable
- Choose the columns new boards start with
- English and German
- Your boards stay readable without the plugin
- No network access, no telemetry

## Usage

Create a board with the Kanban icon in the ribbon, the command **Create new board**, or by right-clicking a folder.

| Action | How |
| --- | --- |
| Add a card | **+ Card** below a column |
| Edit a card | Click it |
| Save | `Enter`, or **Done** on mobile |
| New line | `Shift+Enter`, or `Enter` on mobile |
| Cancel | `Esc` |
| Move a card | Drag it (hold briefly on mobile), or use its menu |
| Delete | Card menu |
| Undo, redo | `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` or `Ctrl/Cmd+Y`, or the tab's menu. After deleting or archiving also with the button in the notice |
| Archive | Card menu, or all cards at once in the column menu. Show the archive in any column menu to bring cards back |
| Add subtasks | Card menu, `Enter` adds another one |
| Priority, tags | Card menu |
| Highlight a tag | Click the tag on a card |
| Sort by priority or tag, color | Column menu |
| Rename, move or delete a column | Column menu, or drag its header to move it |
| View as Markdown | File icon in the top right, or the command **Toggle between board and Markdown** |

## Settings

Under **Settings > Meinys Kanban** you choose which columns new boards start with: their names, colors and order. Existing boards don't change.

## Boards inside notes

Embed an existing board with `![[My board]]`, or put a board right into a note with the command **Insert board into note**:

````markdown
```kanban
## To do %%orange%%

- A card

## Done %%green%%
```
````

Both can be edited in place.

## File format

Any note with `kanban: true` in its properties opens as a board. Each `##` heading is a column, each list item is a card. Priority (⏫ high, ⏺️ medium, 🔽 low) and tags (`#tag`) go at the end of a card's first line. The color of a column is a comment after its title, for example `## To do %%orange%%`, which is invisible in reading view. Available colors: `red`, `orange`, `yellow`, `green`, `cyan`, `blue`, `purple`, `pink`, `brown`, `gray`, `white`, `black`.

Archived cards are in the last section, whose title ends with `%%archive%%`.

```markdown
---
kanban: true
---

## To do

- A card
- [ ] A card with a checkbox
- An important card ⏫ #work
	- [ ] A subtask

## Done
```

## Manual installation

Copy `main.js`, `manifest.json` and `styles.css` from the latest release to `<vault>/.obsidian/plugins/meinys-kanban/`, restart Obsidian and enable the plugin under **Settings > Community plugins**.

## Development

```sh
npm install
npm test
npm run lint
npm run build
```

## License

[MIT](LICENSE). Drag and drop is powered by [SortableJS](https://github.com/SortableJS/Sortable) (MIT).
