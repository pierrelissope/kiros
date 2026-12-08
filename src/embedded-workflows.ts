import { packSkills } from "./pack-skills" with { type: "macro" };

// Package installations already carry the source tree. Only standalone builds need this payload.
export const bundle = packSkills();
