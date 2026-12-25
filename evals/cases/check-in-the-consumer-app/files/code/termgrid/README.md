# termgrid

```ts
import { grid } from "termgrid";

console.log(grid({
	columns: [{ title: "Item" }, { title: "Left", align: "right" }, { title: "Note" }],
	rows: [["Basil", "12", "north window"], { group: "Tools" }, ["Trowel", "1", ""]],
	width: process.stdout.columns,
}));
```

- `columns`: `title`, and `align` (`left` or `right`).
- `rows`: an array of cells, or `{ group }` for a heading between rows. Cells may contain colors and terminal links.
- `width`: how many columns the terminal has. Defaults to 80.

When a table doesn't fit, every column gives up the same share and longer cells end in `…`.
