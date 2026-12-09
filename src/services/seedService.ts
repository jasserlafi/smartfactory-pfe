import { postgresAvailable, FIRESTORE_WRITES_ENABLED } from '../config/database.js';
import { machinesExist, seedMachines }                from '../models/Machine.js';
import { seedWorkers }                                from '../models/Worker.js';
import type { Machine }                               from '../models/Machine.js';
import type { UserProfile }                           from '../models/Worker.js';

const SAMPLE_MACHINES: Machine[] = [
  {
    id: 'MACH001', name: 'Presse Hydraulique A1',     type: 'Presse Hydraulique',
    location: 'Atelier Nord, Ligne 1',      status: 'STOPPED',
    parameters: { temperature: 25, pressure: 0, speed: 0, vibration: 0 },
    thresholds:  { maxTemperature: 100, maxPressure: 10, maxSpeed: 5000, maxVibration: 100 },
  },
  {
    id: 'MACH002', name: 'Robot de Soudage R1',       type: 'Robot de Soudage',
    location: 'Atelier Sud, Ligne 2',       status: 'STOPPED',
    parameters: { temperature: 25, pressure: 0, speed: 0, vibration: 0 },
    thresholds:  { maxTemperature: 120, maxPressure: 5, maxSpeed: 2000, maxVibration: 50 },
  },
  {
    id: 'MACH003', name: "Centre d'Usinage C1",       type: "Centre d'Usinage",
    location: 'Atelier Est, Ligne 3',       status: 'STOPPED',
    parameters: { temperature: 25, pressure: 0, speed: 0, vibration: 0 },
    thresholds:  { maxTemperature: 80,  maxPressure: 3, maxSpeed: 8000, maxVibration: 30 },
  },
  {
    id: 'MACH004', name: 'Convoyeur Automatique CV1', type: 'Système de Convoyage',
    location: 'Zone de Transit',            status: 'STOPPED',
    parameters: { temperature: 25, pressure: 0, speed: 0, vibration: 0 },
    thresholds:  { maxTemperature: 60,  maxPressure: 2, maxSpeed: 1000, maxVibration: 20 },
  },
  {
    id: 'MACH005', name: 'Four de Traitement T1',     type: 'Four Industriel',
    location: 'Atelier Ouest, Zone Chaleur', status: 'STOPPED',
    parameters: { temperature: 25, pressure: 0, speed: 0, vibration: 0 },
    thresholds:  { maxTemperature: 200, maxPressure: 3, maxSpeed: 100,  maxVibration: 15 },
  },
];

const SAMPLE_WORKERS: UserProfile[] = [
  { uid: 'OUV001', code: 'OUV001', name: 'Jean Dupont',   qualification: 'Q3', role: 'worker',     email: 'jean@factory.com' },
  { uid: 'OUV002', code: 'OUV002', name: 'Marie Martin',  qualification: 'Q2', role: 'worker',     email: 'marie@factory.com' },
  { uid: 'OUV003', code: 'OUV003', name: 'Pierre Durand', qualification: 'Q1', role: 'supervisor', email: 'pierre@factory.com' },
  { uid: 'OUV004', code: 'OUV004', name: 'Sophie Leroy',  qualification: 'Q3', role: 'admin',      email: 'sophie@factory.com' },
];

export async function populateSampleData(): Promise<void> {
  const writesEnabled = FIRESTORE_WRITES_ENABLED || postgresAvailable;
  if (!writesEnabled) {
    console.log('Sample data seeding skipped — persistence writes disabled.');
    return;
  }
  try {
    if (await machinesExist()) {
      console.log('Sample data already exists, skipping seed.');
      return;
    }
    console.log('Populating sample data…');

    const workers = SAMPLE_WORKERS;
    const machines = SAMPLE_MACHINES.map((m, i) => ({
      ...m,
      workerId:   workers[i % workers.length].uid,
      workerName: workers[i % workers.length].name,
    }));

    await seedMachines(machines as Machine[]);
    await seedWorkers(workers);

    console.log('Sample data populated successfully.');
  } catch (err) {
    console.warn('Sample data seeding skipped:', (err as Error).message);
  }
}
