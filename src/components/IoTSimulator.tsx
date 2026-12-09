import React, { useState, useEffect } from 'react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { collection, onSnapshot, query } from 'firebase/firestore';
import { Machine } from '../types';

export const IoTSimulator: React.FC = () => {
  const [machines, setMachines] = useState<Machine[]>([]);
  const iotApiKey = (import.meta as any).env?.VITE_IOT_API_KEY ?? '';

  useEffect(() => {
    const q = query(collection(db, 'machines'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const machineData = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as Machine));
        setMachines(machineData);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'machines');
      },
    );

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const interval = setInterval(async () => {
      if (machines.length === 0) return;

      // Randomly pick a machine to update
      const machineToUpdate = machines[Math.floor(Math.random() * machines.length)];

      // Don't update if it's stopped or in maintenance (simulating real behavior)
      if (machineToUpdate.status === 'STOPPED' || machineToUpdate.status === 'MAINTENANCE') return;

      const newParams = {
        temperature: Math.max(20, Math.min(120, machineToUpdate.parameters.temperature + (Math.random() * 4 - 2))),
        pressure: Math.max(1, Math.min(10, machineToUpdate.parameters.pressure + (Math.random() * 0.4 - 0.2))),
        speed: Math.max(0, Math.min(5000, machineToUpdate.parameters.speed + (Math.random() * 100 - 50))),
        vibration: Math.max(0, Math.min(100, machineToUpdate.parameters.vibration + (Math.random() * 2 - 1))),
      };

      // Randomly trigger an error status
      let newStatus = machineToUpdate.status;
      if (Math.random() > 0.98) {
        newStatus = 'ERROR';
      } else if (newStatus === 'ERROR' && Math.random() > 0.8) {
        newStatus = 'NORMAL';
      }

      try {
        await fetch('/api/iot/data', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${iotApiKey}`,
          },
          body: JSON.stringify({
            machineId: machineToUpdate.id,
            status: newStatus,
            parameters: newParams,
            workerId: machineToUpdate.workerId || machineToUpdate.lastWorkerId,
          }),
        });
      } catch (error) {
        // Silent fail for background sim
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [machines]);

  return null; // Background component
};

