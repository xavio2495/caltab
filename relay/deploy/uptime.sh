#!/bin/bash
# Creates a health check of the relay and an email alert when it stops answering. NOT run by anything:
# the check is within the free tier; the alert policy may be billed (about 0.10 USD a month a condition).
#   ./uptime.sh <email to alert>
set -euo pipefail
PROJECT=${PROJECT:-ether8-testnet}
HOSTNAME_=${RELAY_HOSTNAME:-relay.xavio.dev}
email=${1:?usage: ./uptime.sh <email to alert>}
g() { gcloud --project "$PROJECT" --quiet "$@"; }

g services enable monitoring.googleapis.com
g monitoring uptime create caltab-relay --resource-type=uptime-url --resource-labels="host=$HOSTNAME_,project_id=$PROJECT" --protocol=https --path=/health --period=5
channel=$(g beta monitoring channels create --display-name='Caltab relay alerts' --type=email --channel-labels="email_address=$email" --format='value(name)')
check=$(g monitoring uptime list-configs --filter='displayName=caltab-relay' --format='value(name)' | head -1)
policy=$(mktemp)
cat > "$policy" <<JSON
{
  "displayName": "Caltab relay is not answering",
  "combiner": "OR",
  "notificationChannels": ["$channel"],
  "conditions": [{
    "displayName": "health check failing for 10 minutes",
    "conditionThreshold": {
      "filter": "metric.type=\"monitoring.googleapis.com/uptime_check/check_passed\" AND resource.type=\"uptime_url\" AND metric.label.check_id=\"${check##*/}\"",
      "aggregations": [{ "alignmentPeriod": "600s", "perSeriesAligner": "ALIGN_NEXT_OLDER", "crossSeriesReducer": "REDUCE_COUNT_FALSE", "groupByFields": ["resource.label.host"] }],
      "comparison": "COMPARISON_GT",
      "thresholdValue": 1,
      "duration": "600s"
    }
  }]
}
JSON
g alpha monitoring policies create --policy-from-file="$policy"
rm "$policy"
