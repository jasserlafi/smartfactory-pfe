import React, { useState, useEffect } from 'react';
import { Bell, AlertTriangle, Info, CheckCircle, X, Send } from 'lucide-react';
import { socket } from '../socket';

interface Alert {
  id: string;
  type: 'CRITICAL' | 'WARNING' | 'INFO' | 'SUCCESS';
  message: string;
  timestamp: string;
  sender: string;
}

const TYPE_STYLE = {
  CRITICAL: { bg: '#2d0a0a', border: '#991b1b', text: '#ef4444', icon: <AlertTriangle size={15} color="#ef4444" /> },
  WARNING:  { bg: '#1c1400', border: '#92400e', text: '#f59e0b', icon: <AlertTriangle size={15} color="#f59e0b" /> },
  SUCCESS:  { bg: '#052e16', border: '#166534', text: '#22c55e', icon: <CheckCircle size={15} color="#22c55e" /> },
  INFO:     { bg: '#0c1a2e', border: '#1e40af', text: '#60a5fa', icon: <Info size={15} color="#60a5fa" /> },
};

export const RealTimeAlerts: React.FC<{ user: { name: string; role: string } }> = ({ user }) => {
  const [alerts,    setAlerts]    = useState<Alert[]>([]);
  const [isOpen,    setIsOpen]    = useState(false);
  const [message,   setMessage]   = useState('');
  const [alertType, setAlertType] = useState<Alert['type']>('INFO');

  useEffect(() => {
    const handler = (a: Alert) => setAlerts(p => [a, ...p].slice(0, 50));
    socket.on('new-alert', handler);
    return () => { socket.off('new-alert', handler); };
  }, []);

  const sendAlert = (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    socket.emit('send-alert', { type: alertType, message: message.trim(), sender: user.name });
    setMessage('');
  };

  const unread = alerts.length;

  return (
    <>
      {/* Bell button */}
      <button onClick={() => setIsOpen(o => !o)} style={{
        position: 'fixed', bottom: 24, left: 24, zIndex: 70,
        background: '#0f1623', border: '1px solid #1e2a3a', borderRadius: 16,
        padding: '12px 14px', boxShadow: '0 8px 32px rgba(0,0,0,.4)',
        cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, color: '#94a3b8',
        transition: 'all .15s',
      }}>
        <div style={{ position: 'relative' }}>
          <Bell size={20} color={isOpen ? '#3b82f6' : '#94a3b8'} />
          {unread > 0 && (
            <span style={{
              position: 'absolute', top: -8, right: -8,
              background: '#ef4444', color: '#fff', borderRadius: '50%',
              fontSize: 9, fontWeight: 700, width: 16, height: 16,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>{unread > 9 ? '9+' : unread}</span>
          )}
        </div>
        <span style={{ fontSize: 12, fontWeight: 600, color: isOpen ? '#60a5fa' : '#64748b' }}>Alertes</span>
      </button>

      {/* Panel */}
      {isOpen && (
        <div style={{
          position: 'fixed', bottom: 86, left: 24, zIndex: 70,
          width: 340, maxHeight: '65vh', background: '#0f1623',
          border: '1px solid #1e2a3a', borderRadius: 20,
          boxShadow: '0 24px 64px rgba(0,0,0,.6)',
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
          fontFamily: "'Inter', system-ui, sans-serif",
        }}>
          {/* Header */}
          <div style={{ padding: '14px 16px', borderBottom: '1px solid #1e2a3a', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
            <div>
              <p style={{ fontSize: 13, fontWeight: 700, color: '#e2e8f0', margin: 0 }}>Alertes temps réel</p>
              <p style={{ fontSize: 11, color: '#64748b', margin: 0 }}>{unread} notification{unread !== 1 ? 's' : ''}</p>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {alerts.length > 0 && <button onClick={() => setAlerts([])} style={{ fontSize: 11, color: '#64748b', background: 'none', border: 'none', cursor: 'pointer' }}>Tout effacer</button>}
              <button onClick={() => setIsOpen(false)} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: 4 }}><X size={15} /></button>
            </div>
          </div>

          {/* List */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {alerts.length === 0 && (
              <div style={{ textAlign: 'center', padding: '40px 20px', color: '#4a6080' }}>
                <Bell size={28} color="#1e2a3a" style={{ margin: '0 auto 10px' }} />
                <p style={{ fontSize: 13, margin: 0 }}>Aucune alerte</p>
              </div>
            )}
            {alerts.map(a => {
              const ts = TYPE_STYLE[a.type] ?? TYPE_STYLE.INFO;
              return (
                <div key={a.id} style={{
                  background: ts.bg, border: `1px solid ${ts.border}`, borderRadius: 10,
                  padding: '10px 12px', display: 'flex', gap: 10, alignItems: 'flex-start',
                }}>
                  <div style={{ flexShrink: 0, marginTop: 1 }}>{ts.icon}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 12, color: '#cbd5e1', margin: '0 0 3px', lineHeight: 1.4 }}>{a.message}</p>
                    <p style={{ fontSize: 10, color: '#4a6080', margin: 0, fontFamily: 'monospace' }}>
                      {a.sender} · {new Date(a.timestamp).toLocaleTimeString('fr-FR')}
                    </p>
                  </div>
                  <button onClick={() => setAlerts(p => p.filter(x => x.id !== a.id))} style={{ background: 'none', border: 'none', color: '#4a6080', cursor: 'pointer', flexShrink: 0, padding: 2 }}><X size={12} /></button>
                </div>
              );
            })}
          </div>

          {/* Send form */}
          <form onSubmit={sendAlert} style={{ padding: '12px 14px', borderTop: '1px solid #1e2a3a', flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <select value={alertType} onChange={e => setAlertType(e.target.value as any)} style={{
              background: '#131f2e', border: '1px solid #1e2a3a', borderRadius: 8,
              color: '#94a3b8', fontSize: 12, padding: '7px 10px', outline: 'none', width: '100%',
            }}>
              <option value="INFO">INFO</option>
              <option value="WARNING">AVERTISSEMENT</option>
              <option value="CRITICAL">CRITIQUE</option>
              <option value="SUCCESS">SUCCÈS</option>
            </select>
            <div style={{ display: 'flex', gap: 8 }}>
              <input value={message} onChange={e => setMessage(e.target.value)} placeholder="Message d'alerte…"
                style={{ flex: 1, background: '#131f2e', border: '1px solid #1e2a3a', borderRadius: 8, padding: '8px 12px', color: '#e2e8f0', fontSize: 12, outline: 'none' }} />
              <button type="submit" disabled={!message.trim()} style={{
                background: '#1d4ed8', border: 'none', borderRadius: 8, padding: '8px 12px',
                color: '#fff', cursor: 'pointer', opacity: message.trim() ? 1 : .4, display: 'flex', alignItems: 'center',
              }}><Send size={14} /></button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
