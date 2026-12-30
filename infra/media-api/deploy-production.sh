#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd "$(dirname "$0")/../.." && pwd)"
template="$project_dir/infra/media-api/template.yaml"
stack_name="echozine-media-echozine-production"
region="us-east-2"
bucket_name="echozine-media-echozine-production-049637491884-us-east-2"
export AWS_STS_REGIONAL_ENDPOINTS=legacy

deployment_id="${ECHOZINE_PRODUCTION_DEPLOYMENT_ID:-}"
if [[ -z "$deployment_id" ]]; then
  deployment_id="$(aws amplifygen3 deployment list --app echozine --env production --region "$region" \
    --query 'deployments[0].DeploymentId' --output text)"
fi
if [[ -z "$deployment_id" || "$deployment_id" == None ]]; then
  echo "No successful production deployment is available to configure media storage." >&2
  exit 1
fi

backend_url="$(aws amplifygen3 deployment get --app echozine --id "$deployment_id" --env production --region "$region" \
  --query "EnvironmentVariables[?Key=='AMPLIFY_BACKEND_URL'].Value | [0]" --output text)"
publishable_key="$(aws amplifygen3 deployment get --app echozine --id "$deployment_id" --env production --region "$region" \
  --query "EnvironmentVariables[?Key=='AMPLIFY_BACKEND_PUBLISHABLE_KEY'].Value | [0]" --output text)"
backend_branch_arn="$(aws amplifygen3 deployment get --app echozine --id "$deployment_id" --env production --region "$region" \
  --query "EnvironmentVariables[?Key=='AMPLIFY_BACKEND_BRANCH_ARN'].Value | [0]" --output text)"
production_url="$(aws amplifygen3 env get --app echozine --env production --region "$region" --query Url --output text)"
allowed_origin="${ECHOZINE_PRODUCTION_ORIGIN:-${production_url%/}}"
if [[ ! "$allowed_origin" =~ ^https://[^/]+$ ]]; then
  echo "ECHOZINE_PRODUCTION_ORIGIN must be one HTTPS origin with no path." >&2
  exit 1
fi

cd "$project_dir"
NPM_CONFIG_CACHE="${TMPDIR:-/tmp}/echozine-media-npm-cache" \
  sam build --template-file "$template" --build-dir "${TMPDIR:-/tmp}/echozine-media-production-build"
NPM_CONFIG_CACHE="${TMPDIR:-/tmp}/echozine-media-npm-cache" \
  sam deploy \
    --template-file "${TMPDIR:-/tmp}/echozine-media-production-build/template.yaml" \
    --stack-name "$stack_name" \
    --region "$region" \
    --resolve-s3 \
    --capabilities CAPABILITY_IAM \
    --no-confirm-changeset \
    --no-fail-on-empty-changeset \
    --parameter-overrides "BackendUrl=$backend_url" "PublishableKey=$publishable_key" "BackendBranchArn=$backend_branch_arn" "AllowedOrigin=$allowed_origin" "BucketName=$bucket_name"

media_api_url="$(aws cloudformation describe-stacks \
  --stack-name "$stack_name" \
  --region "$region" \
  --query "Stacks[0].Outputs[?OutputKey=='MediaApiUrl'].OutputValue | [0]" \
  --output text)"

aws amplifygen3 var set VITE_ECHOZINE_MEDIA_API_URL "$media_api_url" \
  --app echozine \
  --env production \
  --region "$region"
aws amplifygen3 deploy --app echozine --env production --region "$region" --logs
