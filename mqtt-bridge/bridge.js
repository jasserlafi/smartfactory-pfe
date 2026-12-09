require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const mqtt = require('mqtt');

const MQTT_URL = process.env.MQTT_URL || 'mqtt://localhost:1883';
const DEFAULT_TOPIC = process.env.MQTT_TOPIC || 'smartfactory/telemetry';
const PORT = parseInt(process.env.BRIDGE_PORT || '4000', 10);

const client = mqtt.connect(MQTT_URL);
client.on('connect', () => console.log(`MQTT connected to ${MQTT_URL}`));
client.on('error', (err) => console.error('MQTT error', err));

const app = express();
app.use(cors());
app.use(bodyParser.json());

// POST /publish?topic=optional/topic
app.post('/publish', (req, res) => {
  const topic = req.query.topic || DEFAULT_TOPIC;
  const payload = req.body || {};
  const message = typeof payload === 'string' ? payload : JSON.stringify(payload);

  client.publish(topic, message, { qos: 0 }, (err) => {
    if (err) {
      console.error('Publish error', err);
      return res.status(500).json({ ok: false, error: err.message });
    }
    res.json({ ok: true, topic, size: message.length });
  });
});

app.get('/', (req, res) => res.send('MQTT bridge running'));

app.listen(PORT, () => console.log(`Bridge listening http://localhost:${PORT} -> ${MQTT_URL}`));

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('Shutting down...');
  client.end(true, () => process.exit(0));
});
