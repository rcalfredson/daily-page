# Start a fresh Activity Forest for playtesting

Use a disposable login on `daily-page-test`. You can start exploring and building
before writing a post. Choosing **Enter my forest** or creating the first writing tree creates the
world, so start the app with the owner ID and spatial flag **before either event**.

## Create the login and run Daily Page

From the repository root in Bash, run

```bash
source /home/robert/.nvm/nvm.sh
nvm use 24
export NODE_ENV=development USE_PRODUCTION_DB=false
npm run test-account -- create forest
```

Keep the printed username and password. Paste the printed Account ID at the
prompt in the same terminal. This example grants just the disposable account in this process.
To keep existing developers active too, include their local IDs in the comma-separated
[release allowlist](../forest/release-gating.md). Keep any separate experimental grants you need.

```bash
read -r -p 'Account ID: ' forest_owner_id
DISABLE_BACKGROUND_JOBS=false \
  FOREST_RELEASE_STAGE=development \
  FOREST_DEVELOPMENT_OWNER_IDS="$forest_owner_id" \
  FOREST_HOMESTEAD_DEV_OWNER_IDS="$forest_owner_id" \
  FOREST_SPATIAL_DEV=true \
  npm run local
```

Check that startup reports **daily-page-test**. Leave the server running.
If you run the writing worker separately, give it the same environment.

## Play immediately

Sign in at [localhost:3000/login](http://localhost:3000/login) and open
[Activity Forest](http://localhost:3000/forest). Choose **Enter my forest**
if prompted. Use **View** to switch between Plan and 3D. Open
**Menu → Home & building → Build → Build space → Timber** to try construction.
The clearing is optional.

For these new worlds, the server selects generation 6 with regional water,
bridges and relief. It checks a walking route from the entrance and saves the
entrance protection in the same transaction as the world. Water can be some
distance from the entrance. To verify the generation without walking there,
run this in the browser console on the loaded forest page. Expect `6`.

```js
JSON.parse(document.getElementById('owner-forest-bootstrap').textContent).terrain?.generationVersion
```

No terrain activation command or tree backfill is needed. Trees, markers,
plantings and construction are checked against the terrain as they are added.
Restarting the server with the flags does **not** change a world that already
exists. For a fresh test use a new disposable account. For older worlds see
the [existing-world terrain walkthrough](forest-live-terrain-walkthrough.md).

## Optional writing trees

Create posts through the normal writing UI, or use this Bash block in a second
terminal with `curl` and `jq`. It signs in locally, checks the username and
creates three unlisted posts in the `general` room. Each run adds three posts.
Adjust the port if needed.

```bash
(
  set -euo pipefail
  base=http://localhost:3000
  cookies=$(mktemp)
  trap 'rm -f "$cookies"' EXIT
  read -r -p 'Disposable username: ' forest_user
  read -rs -p 'Password: ' forest_password
  printf '\n'
  printf '%s\n%s\n' "$forest_user" "$forest_password" |
    jq -Rn '{username: input, password: input}' |
    curl -fsS -c "$cookies" -H 'Content-Type: application/json' \
      --data-binary @- "$base/api/v1/auth/login" >/dev/null
  unset forest_password
  curl -fsS -b "$cookies" "$base/api/v1/auth/me" |
    jq -e --arg user "$forest_user" '.username == $user' >/dev/null
  for n in 1 2 3; do
    jq -n --arg title "Forest test post $n" \
      '{title: $title, content: "Lorem ipsum dolor sit amet, consectetur adipiscing elit.", lang: "en", visibility: "unlisted"}' |
      curl -fsS -b "$cookies" -H 'Content-Type: application/json' \
        --data-binary @- "$base/api/v1/rooms/general/blocks" |
      jq -er 'select(.visibility == "unlisted" and ._id) | "Created \(.title) — \(._id)"'
  done
)
```

Give the writing worker a minute, check [Forest Writing](http://localhost:3000/forest/writing)
for the posts, then reload the forest. The same terrain and builds should remain.

## Clean up when finished

Stop the local server with Ctrl+C. In the original terminal, confirm the ID
against the list before deleting. Deletion permanently removes the disposable
account, its writing and its forest, and revokes its sessions.

```bash
npm run test-account -- list
printf 'Test account ID: %s\n' "$forest_owner_id"
```

When ready, run `npm run test-account -- delete "$forest_owner_id"`. If cleanup
is interrupted, repeat the delete command with the same ID.
