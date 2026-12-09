import mqtt, { MqttClient, IClientOptions } from 'mqtt';
import fs from 'fs';

const MQTT_URL               = process.env.MQTT_URL              || 'mqtt://localhost:1883';
export const MQTT_BASE_TOPIC = process.env.MQTT_TOPIC            || 'smartfactory/telemetry';
const MQTT_USERNAME          = process.env.MQTT_USERNAME;
const MQTT_PASSWORD          = process.env.MQTT_PASSWORD;
const MQTT_CA_PATH           = process.env.MQTT_CA_PATH;
const MQTT_CERT_PATH         = process.env.MQTT_CERT_PATH;
const MQTT_KEY_PATH          = process.env.MQTT_KEY_PATH;
const MQTT_REJECT_UNAUTHORIZED = process.env.MQTT_REJECT_UNAUTHORIZED !== 'false';
export const MQTT_PUBLISH_ENABLED = process.env.MQTT_PUBLISH_ENABLED === 'true';
const MQTT_QOS               = Number(process.env.MQTT_QOS || '0') as 0 | 1 | 2;

let mqttClient: MqttClient | null = null;

export function initMqtt(): void {
  if (!MQTT_PUBLISH_ENABLED) {
    console.log('MQTT publishing disabled via MQTT_PUBLISH_ENABLED env flag.');
    return;
  }
  try {
    const opts: IClientOptions = { rejectUnauthorized: MQTT_REJECT_UNAUTHORIZED };
    if (MQTT_USERNAME)  opts.username = MQTT_USERNAME;
    if (MQTT_PASSWORD)  opts.password = MQTT_PASSWORD;
    if (MQTT_CA_PATH   && fs.existsSync(MQTT_CA_PATH))   opts.ca   = fs.readFileSync(MQTT_CA_PATH);
    if (MQTT_CERT_PATH && fs.existsSync(MQTT_CERT_PATH)) opts.cert = fs.readFileSync(MQTT_CERT_PATH);
    if (MQTT_KEY_PATH  && fs.existsSync(MQTT_KEY_PATH))  opts.key  = fs.readFileSync(MQTT_KEY_PATH);

    mqttClient = mqtt.connect(MQTT_URL, opts);
    mqttClient.on('connect', () => console.log(`MQTT connected to ${MQTT_URL}`));
    mqttClient.on('error',   (err) => console.error('MQTT error:', err));
  } catch (err) {
    console.warn('Failed to initialise MQTT client:', err);
  }
}

export function publishMqtt(topic: string, payload: unknown, qosOverride?: 0 | 1 | 2): void {
  if (!MQTT_PUBLISH_ENABLED || !mqttClient?.connected) return;
  try {
    const message = typeof payload === 'string' ? payload : JSON.stringify(payload);
    mqttClient.publish(topic, message, { qos: qosOverride ?? MQTT_QOS }, (err) => {
      if (err) console.error('MQTT publish error:', err);
    });
  } catch (err) {
    console.error('MQTT publish exception:', err);
  }
}
