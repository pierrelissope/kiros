// Bun evaluates this macro when it builds the executable.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

export function packSkills() {
	const root = join(import.meta.dir, "../skills");
	const files: [string, string, number][] = [];
	function visit(dir: string) {
		for (const name of readdirSync(join(root, dir)).sort()) {
			const path = dir ? `${dir}/${name}` : name;
			const full = join(root, path);
			const stat = statSync(full);
			if (stat.isDirectory()) {
				if (name !== "node_modules" && !name.startsWith(".")) visit(path);
			} else if (stat.isFile() && !name.startsWith(".")) {
				files.push([
					path,
					readFileSync(full).toString("base64"),
					stat.mode & 0o111 ? 0o755 : 0o644,
				]);
			}
		}
	}
	visit("");
	const bytes = gzipSync(JSON.stringify(files));
	return {
		digest: new Bun.CryptoHasher("sha256").update(bytes).digest("hex"),
		data: bytes.toString("base64"),
	};
}
