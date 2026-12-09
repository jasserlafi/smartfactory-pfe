import { io } from 'socket.io-client';

const socketUrl = (import.meta as any).env?.VITE_SOCKET_URL || 'http://localhost:3000';
export const socket = io(socketUrl, {
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  reconnectionAttempts: 5
});
