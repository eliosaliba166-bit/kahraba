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
node --test engine.test.mjs | grep -E "^ℹ (pass|fail)"
"$AWS" amplifygen3 deploy --prebuilt public -e "$ENV"
