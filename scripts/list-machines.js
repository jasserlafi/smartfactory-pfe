import fs from 'fs';
import path from 'path';
import { initializeApp } from 'firebase/app';
import { getFirestore, collection, getDocs } from 'firebase/firestore';

async function main() {
  try {
    const cfgPath = path.join(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) {
      console.error('Firebase config file not found:', cfgPath);
      process.exit(2);
    }

    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    const app = initializeApp(cfg);
    const db = getFirestore(app);

    const col = collection(db, 'machines');
    const snap = await getDocs(col);
    if (snap.empty) {
      console.log('No machines found or permission denied (collection empty).');
      return;
    }

    console.log(`Found ${snap.size} machines:`);
    snap.forEach(doc => {
      console.log('-', doc.id, JSON.stringify(doc.data()));
    });
  } catch (err) {
    console.error('Error listing machines:', err && err.message ? err.message : err);
    process.exitCode = 1;
  }
}

main();
