import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

const API_URL = process.env.APP_URL || 'http://localhost:3001';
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

async function updateWorkerStatus(worker, isOnline) {
  try {
    const res = await fetch(`${API_URL}/api/iot/worker-status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_KEY}`
      },
      body: JSON.stringify({
        workerUid: worker.uid,
        isOnline: isOnline,
        name: worker.name,
        qualification: worker.qualification
      })
    });
    if (res.ok) {
      console.log(`[WORKER] ${worker.name} is now ${isOnline ? 'ONLINE' : 'OFFLINE'}`);
    } else {
      console.error(`[ERROR] Failed to update ${worker.name} status: ${res.status} ${res.statusText}`);
    }
  } catch (err) {
    console.error(`[ERROR] Connection error: ${err.message}`);
  }
}

// Track which worker is on which machine
const activeAssignments = new Map(); // machineId -> worker
// Track current telemetry values to drift them naturally
const machineTelemetry = new Map(); // machineId -> { temperature, pressure, speed, vibration }

async function assignWorkerToMachine(worker, machineId) {
  activeAssignments.set(machineId, worker);
  
  if (!machineTelemetry.has(machineId)) {
    machineTelemetry.set(machineId, {
      temperature: 25 + Math.random() * 5,
      pressure: 2 + Math.random(),
      speed: 1200 + Math.random() * 100,
      vibration: 5 + Math.random() * 2
    });
  }

  try {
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
        parameters: machineTelemetry.get(machineId)
      })
    });
    if (res.ok) {
      console.log(`[ASSIGN] ${worker.name} -> ${machineId}`);
    } else {
      console.error(`[ERROR] Failed to assign ${worker.name} to ${machineId}: ${res.status} ${res.statusText}`);
    }
  } catch (err) {
    console.error(`[ERROR] Connection error: ${err.message}`);
  }
}

async function sendTelemetryUpdate() {
  for (const [machineId, worker] of activeAssignments.entries()) {
    const current = machineTelemetry.get(machineId);
    if (!current) continue;

    // Natural drift
    current.temperature = Math.max(20, Math.min(100, current.temperature + (Math.random() * 2 - 1)));
    current.pressure = Math.max(1, Math.min(10, current.pressure + (Math.random() * 0.4 - 0.2)));
    current.speed = Math.max(0, Math.min(5000, current.speed + (Math.random() * 100 - 50)));
    current.vibration = Math.max(0, Math.min(50, current.vibration + (Math.random() * 1 - 0.5)));

    try {
      await fetch(`${API_URL}/api/iot/data`, {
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
          parameters: current
        })
      });
    } catch (err) {
      // Silently fail if server is temporarily unreachable
    }
  }
}

async function runSimulation() {
  console.log('🚀 Worker Simulation Started');
  console.log(`Target: ${API_URL}`);
  
  // Initial online status for all
  for (const worker of WORKERS) {
    await updateWorkerStatus(worker, true);
    await new Promise(r => setTimeout(r, 500));
  }

  // Initial assignment to all machines
  for (let i = 0; i < MACHINES.length; i++) {
    await assignWorkerToMachine(WORKERS[i % WORKERS.length], MACHINES[i]);
  }

  // Telemetry loop: update every 3 seconds
  setInterval(sendTelemetryUpdate, 3000);

  // Re-assignment loop
  while (true) {
    // Wait between 15 and 30 seconds
    const delay = 15000 + Math.random() * 15000;
    await new Promise(r => setTimeout(r, delay));

    const action = Math.random();
    const worker = WORKERS[Math.floor(Math.random() * WORKERS.length)];
    
    if (action > 0.3) {
      // Re-assign to a random machine
      const machineId = MACHINES[Math.floor(Math.random() * MACHINES.length)];
      // Prevent assigning to a machine already assigned to same worker
      if (activeAssignments.get(machineId)?.uid !== worker.uid) {
        await assignWorkerToMachine(worker, machineId);
      }
    } else {
      // Toggle online status
      const isOnline = Math.random() > 0.3; // 70% chance to stay/become online
      await updateWorkerStatus(worker, isOnline);
      if (!isOnline) {
        // Remove from active assignments if offline
        for (const [mId, w] of activeAssignments.entries()) {
          if (w.uid === worker.uid) activeAssignments.delete(mId);
        }
      }
    }
  }
}

runSimulation();
