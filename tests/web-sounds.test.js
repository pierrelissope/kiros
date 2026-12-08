import { expect, test } from "bun:test";
import { Escalations } from "../web/sounds.js";

test("only newly pending decision requests trigger an escalation sound", () => {
	const escalations = new Escalations();
	const first = {
		kind: "decision",
		status: "pending",
		ref: "one",
		revision: 0,
	};
	const second = { ...first, ref: "two" };
	const third = { ...first, ref: "three" };
	const unrelated = [
		{ ...second, kind: "notice" },
		{ ...third, kind: "improvement" },
		{ ...second, ref: "four", status: "expired" },
		{ ...third, ref: "five", status: "rejected" },
	];

	expect(escalations.update([first])).toBe(false);
	expect(escalations.update([first, ...unrelated])).toBe(false);
	expect(escalations.update([first, second, third])).toBe(true);
	expect(escalations.update([third, second, first])).toBe(false);
	expect(escalations.update([first])).toBe(false);
	expect(escalations.update([{ ...first, revision: 1 }])).toBe(true);
	expect(escalations.update([])).toBe(false);
});
