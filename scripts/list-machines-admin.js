import fs from 'fs';
import path from 'path';
import admin from 'firebase-admin';

// Provide service account JSON path via env var SERVICE_ACCOUNT_PATH
// or place the JSON at scripts/service-account.json
const svcPath = process.env.SERVICE_ACCOUNT_PATH || path.join(process.cwd(), 'scripts', 'service-account.json');

if (!fs.existsSync(svcPath)) {
  console.error('Service account file not found:', svcPath);
  console.error('Place your service account JSON at scripts/service-account.json or set SERVICE_ACCOUNT_PATH env var.');
  process.exit(2);
}

const serviceAccount = JSON.parse(fs.readFileSync(svcPath, 'utf8'));

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

async function main() {
  try {
    const snap = await db.collection('machines').get();
    if (snap.empty) {
      console.log('No machines found.');
      return;
    }
    console.log(`Found ${snap.size} machines:`);
    snap.forEach(doc => console.log('-', doc.id, JSON.stringify(doc.data())));
  } catch (err) {
    console.error('Admin error listing machines:', err && err.message ? err.message : err);
    process.exitCode = 1;
  }
}

main();
