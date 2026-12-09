/** What was run on devnet, with its transactions. */
export const PROOF: { what: string; ids: string[] }[] = [
  { what: "Bonded keeper landed an order about 3 s after its window opened", ids: ["2JRYv2hBY6FwKZkZPBazZRoo6BHA8ScxJJbM6ysHzbDKXfLQk8mniuvQK5tApEQsFCR82kkkHHMaXiytXyNtJAyc"] },
  { what: "Keeper cut off on purpose: nothing landed, and the claim paid 0.02 SOL", ids: ["Dkorhrv4HMBgyik4UtC8qopt451p4HwVRues1pUQDj3sFL7LPXztiG9RTLzHmadQWUmaHhQZGmm4WrCyKorH48o"] },
  {
    what: "Six fills from a real Google Sheet, signed by a test script",
    ids: [
      "38fzizdafbG2BMXJ4efAEV8GSSDMALVBGUDNsKtcjMCzq94SaJoc1juVS2jbueoBBeVeJKtfrtu7avKYbXuxSWRi",
      "xV5fggYHyHwQApRZ4TYrELj2Tgdob9YVseWK6FrB4KCNp9YASgQYnuZ4sy7BUE3YNjXJiw6uvR6Pi7erXTiXUk5",
      "4b8BdVA3tceyGSzF6WPVguRSgZCo4HWKDKgyUydTuww49DXJPEs3URftUtSnGxNU6njQjY26t3Tp1TETGKkVUpev",
      "4ppvXijWa6DX3N9QtzoJJkYzN6WsToF7cLQ1M7akzpkvLtB7FW8JCzG42cn1etkVnXByayBSfuno4fDraHFjCpX8",
      "zN6JX9k6RnppqKUHiA8LyM8Y6ta5uxvo4FDN1ta39Xb9hq2Qct14UkLGChNqxxgFAK2CwMGRw1XLS1NiRgXLAPC",
      "31sQfv3QpTNd8Zp6gSva2rB4ta8PNhQWPKBtP19ERjkZm9yHB8AW4D7xRhDBDG4ANvG68cmS86sk1NqaRpaLyvQC",
    ],
  },
  {
    what: "Deposits returned after the window",
    ids: [
      "5iRUeckjqndCJtLYYhJsoijCrSn7XGaW5giVp92QFTX8MUY6BSHiE617GXTfgQ3qDwy3uuHPDDcfcQpT88JyCDAq",
      "5GpPpS7KrB8cZJFWYC8CHEvK5aZiLhWVr9ekHMDXsGygWrB3FdrL4s3zv5NLiktyubfgzu55pnypzD6n5kR7W927",
    ],
  },
];
