Put real Hindi voice notes here for `make stt-bench` (PRD §11: 10 clips before the event).
Each clip needs `<name>.ogg|wav|mp3|m4a` plus `<name>.json` with the expected fields:
`{"village": "Rampur", "area_value": 12, "area_unit": "bigha", "crop": "soybean", "service": "seed_drill"}`
(`crop` and `service` use the English codes). In AI_MODE=fake the `sample*.ogg` files are plain text and score the fake adapters.
Live: set AI_MODE=live and the Sarvam/OpenAI/Gemini keys; every provider with a key is benchmarked.
