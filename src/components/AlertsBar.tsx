import React, { useState, useEffect } from 'react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { collection, query, orderBy, limit, onSnapshot, updateDoc, doc, deleteDoc } from 'firebase/firestore';
import { Alert } from '../types';
import { AlertTriangle, Info, X, Bell, CheckCircle2 } from 'lucide-react';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';

export const AlertsBar: React.FC = () => {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    const q = query(
      collection(db, 'alerts'),
      orderBy('timestamp', 'desc'),
      limit(5)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const alertsData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Alert[];
      setAlerts(alertsData);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'alerts');
    });

    return () => unsubscribe();
  }, []);

  const markAsRead = async (id: string) => {
    try {
      await updateDoc(doc(db, 'alerts', id), { isRead: true });
    } catch (err) {
      console.error('Failed to mark alert as read:', err);
    }
  };

  const clearAlert = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'alerts', id));
    } catch (err) {
      console.error('Failed to delete alert:', err);
    }
  };

  const unreadCount = alerts.filter(a => !a.isRead).length;

  if (alerts.length === 0) return null;

  return (
    <div className="bg-white border-b border-gray-100 px-6 py-2 flex items-center gap-4 overflow-hidden relative group">
      <div className="flex items-center gap-2 shrink-0">
        <div className={cn(
          "p-1.5 rounded-lg",
          unreadCount > 0 ? "bg-red-50 text-red-600 animate-pulse" : "bg-gray-50 text-gray-400"
        )}>
          <Bell size={16} />
        </div>
        <span className="text-[10px] font-black uppercase tracking-widest text-gray-400">Alertes Temps Réel</span>
      </div>

      <div className="flex-1 flex gap-3 overflow-x-auto no-scrollbar py-1">
        <AnimatePresence mode="popLayout">
          {alerts.map((alert) => (
            <motion.div
              key={alert.id}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className={cn(
                "flex items-center gap-3 px-3 py-1.5 rounded-xl border text-xs font-medium whitespace-nowrap transition-all",
                alert.type === 'CRITICAL' ? "bg-red-50 border-red-100 text-red-700" :
                alert.type === 'WARNING' ? "bg-amber-50 border-amber-100 text-amber-700" :
                "bg-blue-50 border-blue-100 text-blue-700",
                alert.isRead && "opacity-50 grayscale-[0.5]"
              )}
            >
              {alert.type === 'CRITICAL' ? <AlertTriangle size={14} /> : <Info size={14} />}
              <span className="font-bold uppercase tracking-tighter">{alert.machineName}:</span>
              <span>{alert.message}</span>
              
              <div className="flex items-center gap-1 ml-2 border-l border-current/10 pl-2">
                {!alert.isRead && (
                  <button 
                    onClick={() => markAsRead(alert.id)}
                    className="hover:bg-current/10 p-0.5 rounded transition-colors"
                    title="Marquer comme lu"
                  >
                    <CheckCircle2 size={12} />
                  </button>
                )}
                <button 
                  onClick={() => clearAlert(alert.id)}
                  className="hover:bg-current/10 p-0.5 rounded transition-colors"
                  title="Supprimer"
                >
                  <X size={12} />
                </button>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {unreadCount > 0 && (
        <div className="absolute right-6 top-1/2 -translate-y-1/2 bg-red-600 text-white text-[8px] font-black px-1.5 py-0.5 rounded-full shadow-lg shadow-red-600/20">
          {unreadCount} NOUVEAU
        </div>
      )}
    </div>
  );
};
