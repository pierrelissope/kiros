const preferenceKey = "kiros.escalationSounds";

export class Escalations {
	previous = null;

	update(items) {
		const current = new Map();
		let added = false;
		for (const { kind, status, ref, revision } of items) {
			if (kind !== "decision" || status !== "pending") continue;
			current.set(ref, revision);
			if (this.previous && this.previous.get(ref) !== revision) added = true;
		}
		this.previous = current;
		return added;
	}
}

export let soundsEnabled = false;
const escalations = new Escalations();
let audio;

export function loadSoundPreference() {
	try {
		soundsEnabled = localStorage.getItem(preferenceKey) === "on";
	} catch {
		// Storage can be unavailable. Keep this tab's preference in memory.
	}
}

export function setSoundsEnabled(enabled) {
	soundsEnabled = enabled;
	try {
		localStorage.setItem(preferenceKey, enabled ? "on" : "off");
		return true;
	} catch {
		return false;
	}
}

export async function unlockSound() {
	try {
		audio ??= new AudioContext();
		if (audio.state !== "running") await audio.resume();
		return audio.state === "running";
	} catch {
		return false;
	}
}

function chime() {
	if (audio?.state !== "running") return;
	const tone = audio.createOscillator();
	const gain = audio.createGain();
	const now = audio.currentTime;
	tone.frequency.setValueAtTime(660, now);
	gain.gain.setValueAtTime(0, now);
	gain.gain.linearRampToValueAtTime(0.13, now + 0.015);
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
	tone.connect(gain).connect(audio.destination);
	tone.start(now);
	tone.stop(now + 0.33);
}

export async function testSound() {
	if (!(await unlockSound())) return false;
	chime();
	return true;
}

export function resetEscalations() {
	escalations.previous = null;
}

export function observeEscalations(items) {
	if (escalations.update(items) && soundsEnabled) chime();
}

export function settingsView() {
	return `<div class="head"><h1>Settings</h1></div>
		<section class="sound-settings" aria-labelledby="sound-heading">
			<h2 id="sound-heading">Notifications</h2>
			<label><input type="checkbox" id="escalation-sounds" aria-describedby="sound-help"> Play a sound for new escalations</label>
			<p id="sound-help">Hear a chime when an agent requests a decision. After opening Kiros, interact with the page once to allow sound.</p>
			<button class="btn" type="button" data-action="test-sound">Test sound</button>
		</section>`;
}
