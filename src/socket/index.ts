import { Server, Socket } from 'socket.io';
import { broadcastAlert }  from '../controllers/AlertController.js';
import type { AlertInsert } from '../models/Alert.js';

let _io: Server;

export function initSocket(io: Server): void {
  _io = io;

  io.on('connection', (socket: Socket) => {
    console.log('Client connected:', socket.id);

    socket.on('send-alert', async (alert: AlertInsert) => {
      await broadcastAlert(alert);
    });

    socket.on('disconnect', () => {
      console.log('Client disconnected:', socket.id);
    });
  });
}

/** Returns the shared Socket.IO instance (throws if called before initSocket). */
export function getIo(): Server {
  if (!_io) throw new Error('Socket.IO not initialised — call initSocket() first.');
  return _io;
}
