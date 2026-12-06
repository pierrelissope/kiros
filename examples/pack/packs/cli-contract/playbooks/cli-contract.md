# Preserve a command-line contract

Use this procedure when a machine consumer reports an incompatible CLI result.

1. Run the registered `cli-contract` check against the pinned baseline. Keep the failing assertion, the observed JSON value and its type. Verify that the command itself ran successfully. A missing executable is a blocked reproduction.
2. Change the smallest part of the command that restores the declared output contract. Preserve exit status and the default human-readable output. Publish the exact candidate commit.
3. Run the same check in a clean checkout of that candidate. An independently enrolled verifier supplies the required evidence when the profile asks for it.
4. Return the failing and passing observations and the candidate. Request the authorized delivery destination and report its observed receipt.
