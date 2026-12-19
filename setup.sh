#!/bin/sh
set -eu
cd "$(dirname "$0")"
node test-env.js
node --test tests/*.test.js
echo "Run node server/index.js to start DudeBot."
