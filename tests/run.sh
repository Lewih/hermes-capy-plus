#!/bin/sh
# Offline test suite (~1 s): plugin install logic, sheet geometry, desktop plugin syntax + node:test.
# (No `cmd && echo` lines: set -e ignores a failure on the left of &&.)
set -e
cd "$(dirname "$0")"
uv run --no-project --with pytest --with pillow python -m pytest -q -c pytest.ini --rootdir . .
node --input-type=module --check < ../desktop/plugin.js
echo "desktop/plugin.js: syntax ok"
node --test --test-reporter=spec plugin.test.mjs
