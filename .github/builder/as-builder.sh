#!/bin/bash
# Runs a command in the copy of the repository as the user "builder", who has no rights and can't get any: none of
# the caller's settings, no sudo, no key. Everything that could run code the agent wrote goes through here.
# More settings can go in front: A=b cmd …
set -euo pipefail
exec sudo -n -u builder setpriv --no-new-privs env -i -C /home/builder/repo HOME=/home/builder USER=builder \
  LANG=C.UTF-8 CI=true NEXT_TELEMETRY_DISABLED=1 PATH="$(dirname "$(command -v node)"):/usr/local/bin:/usr/bin:/bin" "$@"
