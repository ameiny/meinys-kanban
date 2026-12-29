# Meinys Kanban

Simple Kanban boards for [Obsidian](https://obsidian.md), stored as plain Markdown files. Works on desktop and mobile.

- Add, edit, rename and delete columns and cards
- Drag and drop cards and columns, with touch support
- Markdown in cards, including `[[links]]`, nested lists and checkboxes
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
| Checkbox, delete | Card menu |
| Rename, move or delete a column | Column menu, or drag its header to move it |
| View as Markdown | File icon in the top right, or the command **Toggle between board and Markdown** |

## File format

Any note with `kanban: true` in its properties opens as a board. Each `##` heading is a column, each list item is a card.

```markdown
---
kanban: true
---

## To do

- A card
- [ ] A card with a checkbox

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
