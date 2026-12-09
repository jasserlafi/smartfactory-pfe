// Shared in-memory cache for machine state.
// Kept as a standalone service so both the controller and the Socket.IO
// gateway can import it without creating circular dependency chains.

export interface CachedMachine {
  id:          string;
  status:      string;
  parameters:  Record<string, unknown>;
  workerId?:   string;
  workerName?: string;
  updatedAt?:  string;
}

export const memoryMachinesCache = new Map<string, CachedMachine>();
