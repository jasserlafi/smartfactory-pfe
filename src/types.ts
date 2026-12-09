export interface UserProfile {
  uid: string;
  code: string;
  name: string;
  qualification: 'Q1' | 'Q2' | 'Q3';
  role: 'admin' | 'user' | 'supervisor';
  email: string;
  lastActive?: any;
  isOnline?: boolean;
}

export interface MachineParameters {
  temperature: number;
  pressure: number;
  speed: number;
  vibration: number;
  // Production metrics used by SupervisionDashboard
  piecesProduced?: number;
  piecesProducedTotal?: number;
}


export interface MachineThresholds {
  maxTemperature: number;
  maxPressure: number;
  maxSpeed: number;
  maxVibration: number;
}

export interface Machine {
  id: string;
  name: string;
  type: string;
  location: string;
  status: 'NORMAL' | 'STOPPED' | 'MAINTENANCE' | 'ERROR';
  parameters: MachineParameters;
  thresholds?: MachineThresholds;
  lastWorkerId?: string;
  workerId?: string;
  workerName?: string;
  lastOperationCode?: number;
  updatedAt: any;
}

export interface Alert {
  id?: string;
  machineId: string;
  machineName: string;

  // Fields used across the UI
  type?: 'CRITICAL' | 'WARNING' | 'INFO' | 'SECURITY' | 'QUALITY';
  message?: string;
  isRead?: boolean;

  // Threshold/telemetry alert fields (some may be missing depending on server)
  parameter?: keyof MachineParameters;
  value?: number;
  threshold?: number;
  timestamp: any;
  status?: 'NEW' | 'ACKNOWLEDGED' | 'RESOLVED';
}


export interface OperationLog {
  id?: string;
  workerId: string;
  machineId: string;
  operationCode: number;
  timestamp: any;
  duration?: number;
}

export const OPERATION_CODES = [
  { code: 0, label: 'MONTAGE/DEMONTAGE', type: 'NORMAL', desc: 'Mise en place ou retrait d’outillage' },
  { code: 1, label: 'DÉMARRAGE SÉRIE', type: 'SPECIAL+', desc: 'Lancement d’une nouvelle série de production' },
  { code: 2, label: 'RÉGLAGE PRODUCTION', type: 'SPECIAL+', desc: 'Ajustement des paramètres de production' },
  { code: 3, label: 'PANNE MACHINE', type: 'NORMAL', desc: 'Arrêt pour dysfonctionnement machine' },
  { code: 4, label: 'PANNE MOULE', type: 'NORMAL', desc: 'Arrêt pour problème d’outillage' },
  { code: 5, label: 'PANNE PÉRIPHÉRIQUE', type: 'NORMAL', desc: 'Arrêt pour problème équipement auxiliaire' },
  { code: 6, label: 'ATTENTE ÉTUVAGE', type: 'NORMAL', desc: 'Attente séchage ou traitement matière' },
  { code: 7, label: 'ATTENTE QUALITÉ', type: 'NORMAL', desc: 'Attente validation qualité' },
  { code: 8, label: 'ATTENTE RÉGLEUR', type: 'NORMAL', desc: 'Attente intervention technicien' },
  { code: 9, label: 'ATTENTE OPÉRATEUR', type: 'NORMAL', desc: 'Attente intervention ouvrier' },
  { code: 10, label: 'ATTENTE COMPOSANTS', type: 'NORMAL', desc: 'Attente approvisionnement matière' },
  { code: 11, label: 'ATTENTE MOULE', type: 'NORMAL', desc: 'Attente changement d’outillage' },
];
