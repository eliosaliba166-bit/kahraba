#!/usr/bin/env bash
# Deploy Kahraba to the preview environment. Writes public/backend.json (URL + publishable key, both client-safe) from the CLI first.
# Production needs the owner's explicit yes: run with PROD=1 only then.
set -euo pipefail
cd "$(dirname "$0")"
AWS="${AWS:-/c/Program Files/Amazon/AWSCLIV2/aws.exe}"
export AWS_AMPLIFY_TELEMETRY=0 AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-eu-west-1}"
ENV="${PROD:+production}"; ENV="${ENV:-preview}"
URL=$("$AWS" amplifygen3 backend info --app kahraba --env "$ENV" --query BackendUrl --output text)
KEY=$("$AWS" amplifygen3 backend info --app kahraba --env "$ENV" --query PublishableKey --output text)
printf '{"url":"%s","key":"%s"}\n' "$URL" "$KEY" > public/backend.json
node --test engine.test.mjs owner.test.mjs | grep -E "^ℹ (pass|fail)"
# cache-bust the module links so visitors never run a stale engine against new data
V=$(date +%s)
sed -i "s/engine.mjs?v=[0-9]*/engine.mjs?v=$V/; s/owner.mjs?v=[0-9]*/owner.mjs?v=$V/; s/backend-client.js?v=[0-9]*/backend-client.js?v=$V/" public/index.html
"$AWS" amplifygen3 deploy --prebuilt public -e "$ENV"
