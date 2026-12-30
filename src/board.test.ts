import test from "node:test";
import assert from "node:assert/strict";
import {
	addSubtask, archiveCards, changeSubtask, colorOf, isBoard, isFileName, newBoard, newCard, newColumns, parse, readMeta, readSubtasks, replaceBlock, serialize, sortCards, toGroup, withColor, withoutColor, writeMeta,
} from "./board";

const NEW_BOARD = newBoard(["To do %%blue%%", "In progress %%yellow%%", "Done %%green%%"]);

const FULL = `---
kanban: true
tags: [a]
---

### Title

Intro

## Open

- One
- [ ] Two with [[Link]]
	- Sub item
		- deeper

	Paragraph
- [x] Three

Free text
second line

\`\`\`md
## not a column

- not a card
\`\`\`

- Four

## Empty

## End

* Star
  line two
`;

void test("round trip keeps everything", () => assert.equal(serialize(parse(FULL)), FULL));
void test("new board is stable", () => {
	assert.ok(isBoard(NEW_BOARD));
	assert.equal(serialize(parse(NEW_BOARD)), NEW_BOARD);
});
void test("structure", () => {
	const b = parse(FULL);
	assert.deepEqual(b.columns.map((c) => [c.title, c.cards.length]), [["Open", 6], ["Empty", 0], ["End", 1]]);
	assert.equal(b.columns[0].cards[1].text, "Two with [[Link]]\n- Sub item\n\t- deeper\n\nParagraph");
	assert.equal(b.columns[0].cards[2].check, "x");
});
void test("CRLF", () => assert.equal(serialize(parse(FULL.replace(/\n/g, "\r\n"))), FULL));
void test("multi-line card with heading and open code fence does not swallow neighbours", () => {
	const b = parse(NEW_BOARD);
	b.columns[0].cards.push(newCard("a\n## b\n```\nc"), newCard("d"));
	assert.deepEqual(parse(serialize(b)), b);
});
void test("only real boards are detected", () => {
	assert.ok(!isBoard("## A\n\nkanban: true"));
	assert.ok(!isBoard("---\nkanban: false\n---\n"));
	assert.ok(isBoard("---\r\ntitle: x\r\nkanban: true\r\n---\r\n"));
});

void test("priority and groups", () => {
	assert.deepEqual(readMeta("Text ⏫ #work #a/b\nmore #x"), { body: "Text\nmore #x", priority: "high", groups: ["work", "a/b"] });
	assert.deepEqual(readMeta("#work"), { body: "", priority: null, groups: ["work"] });
	assert.deepEqual(readMeta("See #work today"), { body: "See #work today", priority: null, groups: [] });
	assert.deepEqual(readMeta("Issue #12"), { body: "Issue #12", priority: null, groups: [] });
	assert.deepEqual(readMeta("C#work"), { body: "C#work", priority: null, groups: [] });
	assert.equal(readMeta("A #Büro 🔺").groups[0], "Büro");
	const text = writeMeta({ body: "A\nB", priority: "low", groups: ["x"] });
	assert.equal(text, "A 🔽 #x\nB");
	assert.deepEqual(readMeta(text), { body: "A\nB", priority: "low", groups: ["x"] });
	assert.equal(writeMeta({ body: "A", priority: "medium", groups: ["x"] }), "A ⏺️ #x");
	for (const icon of ["⏺️", "⏺", "🔼"]) assert.deepEqual(readMeta(`A ${icon} #x`), { body: "A", priority: "medium", groups: ["x"] });
	assert.equal(toGroup(" #Neues Büro! "), "Neues-Büro");
	assert.equal(toGroup("123"), "");
});
void test("sorting keeps free text in place", () => {
	const c = parse("## A\n\n- a\n- b 🔽 #z\n\nfree\n\n- c ⏫\n- d #b\n").columns[0];
	sortCards(c, "priority");
	assert.deepEqual(c.cards.map((x) => x.text), ["c ⏫", "b 🔽 #z", "free", "a", "d #b"]);
	sortCards(c, "group");
	assert.deepEqual(c.cards.map((x) => x.text), ["d #b", "b 🔽 #z", "free", "c ⏫", "a"]);
});
void test("column colors", () => {
	assert.equal(colorOf("To do %%blue%%"), "blue");
	assert.equal(colorOf("To do"), null);
	assert.equal(colorOf("To do %%note%%"), null);
	assert.equal(withoutColor("To do %%blue%%"), "To do");
	assert.equal(withColor("To do %%blue%%", "red"), "To do %%red%%");
	assert.equal(withColor("To do %%blue%%", null), "To do");
	assert.equal(withColor("", "blue"), "%%blue%%");
	assert.equal(colorOf("%%blue%%"), "blue");
	// Emojis instead of the comment
	assert.equal(colorOf("🩷 To do"), "pink");
	assert.equal(withColor("⚪\ufe0f To do", "white"), "To do %%white%%");
	assert.equal(withColor("🔵 To do", null), "To do");
});
void test("replaces only the matching code block", () => {
	const block = (s: string) => "```kanban\n" + s + "\n```";
	const note = `a\n\n${block("## A")}\n\n${block("## A")}\n\n${block("## B")}\n`;
	assert.equal(replaceBlock(note, 6, "## A", "## C"), `a\n\n${block("## A")}\n\n${block("## C")}\n\n${block("## B")}\n`);
	assert.equal(replaceBlock(note, null, "## A", "## C"), null);
	assert.equal(replaceBlock(note, 2, "## changed", "## C"), null);
	assert.equal(replaceBlock(note, null, "## B", "## C"), note.replace("## B", "## C"));
	assert.equal(replaceBlock("```kanban\n```", 0, "", "## A\n"), block("## A"));
	assert.equal(replaceBlock("```md\n```kanban\n## A\n```", null, "## A", "## C"), null);
});
void test("code block in callouts, with CRLF and with nested fences", () => {
	assert.equal(replaceBlock("> [!note]\n> ```kanban\n> ## A\n>\n> - x\n> ```", null, "## A\n\n- x", "## A\n\n- y"),
		"> [!note]\n> ```kanban\n> ## A\n>\n> - y\n> ```");
	assert.equal(replaceBlock("```kanban\r\n## A\r\n```\r\nz", 0, "## A", "## B"), "```kanban\r\n## B\r\n```\r\nz");
	const nested = replaceBlock("```kanban\n## A\n```", 0, "## A", "## A\n\n- x\n\t```\n\tcode\n\t```");
	assert.equal(nested, "````kanban\n## A\n\n- x\n\t```\n\tcode\n\t```\n````");
});

void test("subtasks", () => {
	const text = "Test ⏫ #x\nNote\n- [ ] T1\n\t- detail\n- plain\n- [x] T2\n```\n- [ ] code\n```";
	const { rest, subtasks } = readSubtasks(text);
	assert.equal(rest, "Test ⏫ #x\nNote\n- plain\n```\n- [ ] code\n```");
	assert.deepEqual(subtasks.map((s) => [s.check, s.title, s.details]), [[" ", "T1", "- detail"], ["x", "T2", ""]]);
	assert.equal(changeSubtask(text, 0, { check: "x" }), text.replace("[ ] T1", "[x] T1"));
	assert.equal(changeSubtask(text, 1, { title: "Neu" }), text.replace("T2", "Neu"));
	assert.equal(changeSubtask(text, 0, null), text.replace("- [ ] T1\n\t- detail\n", ""));
	assert.equal(changeSubtask(text, 9, null), text);
	assert.equal(addSubtask(text, "T3"), text.replace("T2", "T2\n- [ ] T3"));
	assert.equal(addSubtask("Test", "T1"), "Test\n- [ ] T1");
	assert.deepEqual(readSubtasks("Only\n\ntext"), { rest: "Only\n\ntext", subtasks: [] });
});
void test("subtasks survive saving as an indented list", () => {
	const b = parse(NEW_BOARD);
	b.columns[0].cards.push(newCard(addSubtask(addSubtask("Test", "T1"), "T2")), newCard("Next"));
	const md = serialize(b);
	assert.ok(md.includes("- Test\n\t- [ ] T1\n\t- [ ] T2\n- Next"));
	assert.deepEqual(parse(md), b);
});

void test("new boards leave out columns without a name", () => {
	assert.equal(newColumns(["Offen %%orange%%", "", "%%red%%", "Done"]), "## Offen %%orange%%\n\n## Done\n");
	assert.equal(isBoard(newBoard([])), true);
});

void test("archive is kept as the last section", () => {
	const b = parse("## A\n\n- 1\n- 2\n- 3\n\n## B\n");
	const [a] = b.columns;
	archiveCards(b, a, [a.cards[1]], "Archive");
	archiveCards(b, a, a.cards, "Ignored");
	const text = "## A\n\n## B\n\n## Archive %%archive%%\n\n- 1\n- 3\n- 2\n";
	assert.equal(serialize(b), text);
	const again = parse(text);
	assert.deepEqual([again.columns.length, again.archive?.cards.length], [2, 3]);
	assert.equal(serialize(again), text);
});
void test("several archives are merged, an empty one disappears", () => {
	assert.equal(serialize(parse("## X %%archive%%\n\n- 1\n\n## A\n\n## Y %% archive %%\n\n- 2\n")), "## A\n\n## X %%archive%%\n\n- 1\n- 2\n");
	assert.equal(serialize(parse("## A\n\n## X %%archive%%\n")), "## A\n");
	assert.equal(parse("## Archive\n").archive, null);
});
void test("file names", () => {
	for (const name of ["Kanban", "Café 2.0", "ä (1)", "a"]) assert.ok(isFileName(name), name);
	for (const name of ["", ".a", "a/b", "a\\b", "a:b", "a#b", "[a]", "a|b", "what?"]) assert.ok(!isFileName(name), name);
});
