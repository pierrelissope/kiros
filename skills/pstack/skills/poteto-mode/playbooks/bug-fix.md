# Bug fix

Use this method when the operator asks you to fix a bug in this repository. Read the local project instructions and identify the affected checkout, expected behavior, and reproduction.

1. Reproduce the failure on the affected interface or command with safe test data. Save the command or actions and the actual result. If the failure cannot be reproduced, record what you tried and what remains uncertain.
2. Trace the failure to its cause. Test competing explanations against the reproduction or with a focused probe. Use a disposable fixture when a real environment requires access you lack.
3. Make the smallest change that addresses the proven cause. Add a regression test when it captures the observable failure. Keep the fixture and expected result in the project's test suite.
4. Repeat the original reproduction in the same environment. Run the relevant checks from the project's scripts, test suite, or contribution guide. Use the project's approval rules for commands that need access or change shared state.
5. Report the cause, the change, and the before and after results. Identify checks you could not run.

This Markdown file describes the method. Run the project's test commands separately and use the delivery workflow agreed with the operator.
