
import dotenv from 'dotenv';
dotenv.config();

const API_URL = process.env.APP_URL || 'http://127.0.0.1:3000';
const API_KEY = process.env.IOT_API_KEY || 'local-dev-key';

const WORKERS = [
  { uid: 'OUV001', name: 'Jean Dupont', qualification: 'Q3' },
  { uid: 'OUV002', name: 'Marie Martin', qualification: 'Q2' },
  { uid: 'OUV003', name: 'Pierre Durand', qualification: 'Q1' },
  { uid: 'OUV004', name: 'Sophie Leroy', qualification: 'Q3' },
  { uid: 'OUV005', name: 'Lucas Dubois', qualification: 'Q2' },
  { uid: 'OUV006', name: 'Emma Bernard', qualification: 'Q1' },
  { uid: 'OUV007', name: 'Thomas Petit', qualification: 'Q3' }
];

const MACHINES = ['MACH001', 'MACH002', 'MACH003', 'MACH004', 'MACH005'];

async function assign(worker, machineId) {
  try {
    // 1. Ensure worker is online
    await fetch(`${API_URL}/api/iot/worker-status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_KEY}`
      },
      body: JSON.stringify({
        workerUid: worker.uid,
        isOnline: true,
        name: worker.name,
        qualification: worker.qualification
      })
    });

    // 2. Assign to machine
    const res = await fetch(`${API_URL}/api/iot/data`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_KEY}`
      },
      body: JSON.stringify({
        machineId: machineId,
        workerId: worker.uid,
        workerName: worker.name,
        status: 'NORMAL',
        parameters: {
          temperature: 45.5,
          pressure: 2.5,
          speed: 1500,
          vibration: 8.2
        }
      })
    });
    
    if (res.ok) {
      console.log(`✅ Assigned ${worker.name} to ${machineId}`);
    } else {
      console.error(`❌ Failed to assign ${worker.name} to ${machineId}: ${res.status}`);
    }
  } catch (err) {
    console.error(`❌ Error assigning ${worker.name} to ${machineId}: ${err.message}`);
  }
}

async function run() {
  console.log('🚀 Assigning operators to all machines...');
  for (let i = 0; i < MACHINES.length; i++) {
    const worker = WORKERS[i % WORKERS.length];
    await assign(worker, MACHINES[i]);
  }
  console.log('✨ All machines assigned.');
}

run();
