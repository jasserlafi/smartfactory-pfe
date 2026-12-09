import dotenv from 'dotenv';
dotenv.config();

const API_URL = process.env.APP_URL || 'http://localhost:3000';
const API_KEY = process.env.IOT_API_KEY || 'local-dev-key';

const WORKERS = [
  { uid: 'OUV001', name: 'Jean Dupont' },
  { uid: 'OUV002', name: 'Marie Martin' },
  { uid: 'OUV003', name: 'Pierre Durand' },
  { uid: 'OUV004', name: 'Sophie Leroy' },
  { uid: 'OUV005', name: 'Lucas Dubois' }
];

const MACHINES = ['MACH001', 'MACH002', 'MACH003', 'MACH004', 'MACH005'];

async function forceAssign() {
  console.log('🚀 Force assigning operators to all machines...');
  
  for (let i = 0; i < MACHINES.length; i++) {
    const machineId = MACHINES[i];
    const worker = WORKERS[i % WORKERS.length];
    
    try {
      // First ensure worker is online
      await fetch(`${API_URL}/api/iot/worker-status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${API_KEY}` },
        body: JSON.stringify({ workerUid: worker.uid, isOnline: true, name: worker.name })
      });

      // Then assign to machine
      const res = await fetch(`${API_URL}/api/iot/data`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${API_KEY}` },
        body: JSON.stringify({
          machineId: machineId,
          workerId: worker.uid,
          workerName: worker.name,
          status: 'NORMAL',
          parameters: { temperature: 35, pressure: 2.5, speed: 1500, vibration: 10 }
        })
      });
      
      if (res.ok) {
        console.log(`✅ [SUCCESS] Assigned ${worker.name} to ${machineId}`);
      } else {
        console.error(`❌ [ERROR] Failed for ${machineId}: ${res.status}`);
      }
    } catch (err) {
      console.error(`❌ [ERROR] Connection error for ${machineId}: ${err.message}`);
    }
  }
}

forceAssign();
