# Tests

Requires Node 22 or newer. No install step:

    node --test "tests/*.test.mjs"

They run the real modules against a small Foundry stub in `tests/helpers`. They do not replace a check in a live Foundry v14 world. Tests that need the source books or the local preview are kept out of this repository.
