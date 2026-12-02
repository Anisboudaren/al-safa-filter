#!/usr/bin/env bash
# Deploy the latest main branch on the live server.
# Run on the VPS:  cd /var/www/al-safa-filter && bash deploy.sh
# From Windows:    ssh live 'cd /var/www/al-safa-filter && bash deploy.sh'
set -euo pipefail

APP_DIR=/var/www/al-safa-filter
PM2_NAME=alsafa
BRANCH=main

cd "$APP_DIR"

# 1. Refuse to deploy over local edits on the server: they would be lost or block the pull.
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Server has uncommitted changes to tracked files. Commit them to git or discard them first:"
  git status --short --untracked-files=no
  exit 1
fi

PREV=$(git rev-parse --short HEAD)
echo "Current version: $PREV"

# 2. Get the new code.
git fetch origin "$BRANCH"
git merge --ff-only "origin/$BRANCH"
NEW=$(git rev-parse --short HEAD)
echo "Deploying: $PREV -> $NEW"
git log --oneline "$PREV..$NEW" || true

# 3. Install exactly what the lockfile says, then build.
pnpm install --frozen-lockfile
pnpm build

# 4. Restart and check the site answers.
pm2 restart "$PM2_NAME" --update-env
sleep 5
if curl -fsS -o /dev/null http://127.0.0.1:3000/; then
  echo "Deployed $NEW. Site is up."
else
  echo "Site did not answer on port 3000 after restart. Check: pm2 logs $PM2_NAME"
  echo "To roll back: git reset --hard $PREV && pnpm install --frozen-lockfile && pnpm build && pm2 restart $PM2_NAME"
  exit 1
fi
