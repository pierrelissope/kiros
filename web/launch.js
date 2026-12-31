async function clearBadge() {
	if (!document.hasFocus()) return;
	try {
		localStorage.removeItem("kiros:badge-owner");
	} catch {}
	try {
		await navigator.clearAppBadge?.();
	} catch {
		// The browser may deny badge access even when the API exists.
	}
}

function restoreProject() {
	try {
		const path = localStorage.getItem("kiros:last-project");
		if (/^\/p\/[a-zA-Z0-9_-]+\/(react|legacy\/)?$/.test(path))
			location.replace(path);
	} catch {
		// Keep the project list available when storage is disabled.
	}
}

window.addEventListener("focus", clearBadge);
clearBadge();
if (location.pathname === "/launch") restoreProject();
