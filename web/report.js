// The opaque frame may suggest a quote. Only the reader can edit or send it.
export function bindReport(frame, path, comment) {
	const url = new URL(path, location.href);
	url.searchParams.set("mode", "reader");
	window.addEventListener("message", (event) => {
		if (event.source !== frame.contentWindow || event.origin !== "null") return;
		const { type, quote, anchor } = event.data ?? {};
		if (
			type !== "report.comment" ||
			typeof quote !== "string" ||
			!quote.trim() ||
			quote.length > 600 ||
			typeof anchor !== "string" ||
			!/^\d{1,8}((:\d{1,8}){4})?$/.test(anchor)
		)
			return;
		comment({ quote, anchor });
	});
	frame.src = url.href;
	return (anchor) => {
		frame.contentWindow?.postMessage({ type: "report.focus", anchor }, "*");
	};
}
