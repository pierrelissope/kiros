import {
	cpSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	renameSync,
	rmSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { git } from "./project";

export function localConfig(state: string, id: string) {
	return join(state, "local", Buffer.from(id).toString("hex"));
}

// Install the complete directory in one rename so a retry never sees half a copy.
export function copyConfig(source: string, destination: string) {
	const temp = mkdtempSync(join(dirname(destination), ".kiros-copy-"));
	try {
		const copy = join(temp, "config");
		cpSync(source, copy, {
			recursive: true,
			filter(path) {
				const stat = lstatSync(path);
				if (
					(!stat.isFile() && !stat.isDirectory()) ||
					basename(path).toLowerCase() === ".git"
				)
					throw Error(
						`Local .kiros supports regular files and directories only: ${path}`,
					);
				return true;
			},
		});
		renameSync(copy, destination);
	} finally {
		rmSync(temp, { recursive: true, force: true });
	}
}

export function captureConfig(
	root: string,
	target: string,
	base: string,
	storage: string,
) {
	// A failed admission may have left a copy before its database transaction committed.
	if (existsSync(target)) rmSync(target, { recursive: true });
	if (storage !== "local") return;
	if (
		git(root, "ls-tree", base, "--", ".kiros") ||
		git(root, "ls-files", "--", ".kiros")
	)
		throw Error("Local storage requires an untracked .kiros directory.");
	mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
	copyConfig(join(root, ".kiros"), target);
}
