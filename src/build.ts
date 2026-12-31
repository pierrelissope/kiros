import { build } from "vite";

process.env.NODE_ENV = "production";
const web = await build({
	configFile: false,
	publicDir: false,
	build: {
		write: false,
		modulePreload: false,
		rolldownOptions: { input: "web/react.tsx" },
	},
});
if (
	!("output" in web) ||
	web.output.length !== 1 ||
	web.output[0].type !== "chunk"
)
	throw Error("Expected one self-contained React entry chunk.");

await Bun.build({
	entrypoints: ["src/cli.ts"],
	compile: { outfile: Bun.argv[2] ?? "dist/kiros" },
	define: { KIROS_REACT_JS: JSON.stringify(web.output[0].code) },
});
