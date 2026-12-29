import test from "node:test";
import assert from "node:assert/strict";
import { isBoard, NEW_BOARD, newCard, parse, serialize } from "./board";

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
