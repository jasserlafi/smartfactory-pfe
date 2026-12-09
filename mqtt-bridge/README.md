# MQTT Bridge (HTTP -> MQTT)

This small bridge accepts telemetry via HTTP POST and forwards it to an MQTT broker. It's useful when a browser simulation cannot speak MQTT directly and you want to push telemetry off-browser.

Files:
- `bridge.js`: Express server that publishes to MQTT
- `package.json`: minimal dependencies

Quick start

1. Install dependencies:

```bash
cd mqtt-bridge
npm install
```

2. Create a `.env` (optional) to configure the broker and topic:

```
MQTT_URL=mqtt://localhost:1883
MQTT_TOPIC=smartfactory/telemetry
BRIDGE_PORT=4000
```

3. Run the bridge:

```bash
npm start
```

Publish from the browser (example):

```js
fetch('http://localhost:4000/publish', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ machineId: 'm1', temp: 72.1, ts: Date.now() })
});
```

Publish with curl:

```bash
curl -X POST http://localhost:4000/publish -H "Content-Type: application/json" -d '{"machineId":"m1","temp":72.1}'
```

Subscribe with any MQTT client to `smartfactory/telemetry` (or the topic you configured) to receive the messages.

Integration notes
- The bridge is intentionally simple. For production add authentication (API key, TLS) and rate-limiting.
- If you already have `/api/iot/data` in `server.ts`, you can either have the browser post to the server or post to this bridge; either can then publish to MQTT.
