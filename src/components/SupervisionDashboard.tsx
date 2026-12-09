import React, { useState, useEffect, useMemo } from 'react';
import { db, handleFirestoreError, OperationType, auth } from '../firebase';
import { collection, onSnapshot, query, orderBy, limit, doc, updateDoc, serverTimestamp, addDoc, deleteDoc } from 'firebase/firestore';
import { Machine, Alert, UserProfile, MachineThresholds } from '../types';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { format } from 'date-fns';
import {
  BarChart2, Activity, Settings, Users, Power, RotateCcw,
  Sliders, X, Plus, Shield, Cpu, AlertTriangle, CheckCircle,
  TrendingUp, Zap, Wind, Thermometer, Gauge, Trash2,
} from 'lucide-react';

const S: Record<string, React.CSSProperties> = {
  card:   { background: '#131f2e', border: '1px solid #1e2a3a', borderRadius: 12, padding: 20 },
  cardSm: { background: '#131f2e', border: '1px solid #1e2a3a', borderRadius: 10, padding: 16 },
  badge:  { borderRadius: 6, padding: '3px 10px', fontSize: 11, fontWeight: 700 },
};

const statusColor = (s: string) => ({
  NORMAL:      { bg: '#052e16', text: '#22c55e', border: '#166534' },
  STOPPED:     { bg: '#0c1a2e', text: '#60a5fa', border: '#1e40af' },
  MAINTENANCE: { bg: '#1c1400', text: '#f59e0b', border: '#92400e' },
  ERROR:       { bg: '#2d0a0a', text: '#ef4444', border: '#991b1b' },
}[s] ?? { bg: '#1e2a3a', text: '#94a3b8', border: '#334155' });

function KpiCard({ label, value, unit, sub, color }: { label: string; value: string | number; unit?: string; sub?: string; color: string }) {
  return (
    <div style={{ ...S.card, borderTop: `3px solid ${color}` }}>
      <p style={{ fontSize: 10, color: '#64748b', letterSpacing: '0.12em', textTransform: 'uppercase', margin: '0 0 8px' }}>{label}</p>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, margin: '0 0 6px' }}>
        <span style={{ fontSize: 36, fontWeight: 800, color: '#e2e8f0', lineHeight: 1 }}>{value}</span>
        {unit && <span style={{ fontSize: 14, color: '#64748b' }}>{unit}</span>}
      </div>
      {sub && <p style={{ fontSize: 12, color, margin: 0 }}>{sub}</p>}
    </div>
  );
}

function MachineCard({ m, onControl }: { m: Machine; onControl: (id: string, action: 'STOP' | 'RESET' | 'MAINTENANCE') => void }) {
  const sc = statusColor(m.status);
  return (
    <div style={{
      ...S.cardSm,
      border: `1px solid ${sc.border}`,
      background: sc.bg,
      display: 'flex', flexDirection: 'column', gap: 12,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <p style={{ fontSize: 11, color: '#64748b', margin: '0 0 2px', fontFamily: 'monospace' }}>{m.id}</p>
          <p style={{ fontSize: 14, fontWeight: 700, color: '#e2e8f0', margin: 0 }}>{m.name}</p>
        </div>
        <span style={{ ...S.badge, background: sc.bg, color: sc.text, border: `1px solid ${sc.border}` }}>{m.status}</span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        {[
          { label: 'Temp',     value: `${m.parameters?.temperature?.toFixed(1) ?? 0}°C` },
          { label: 'Pression', value: `${m.parameters?.pressure?.toFixed(1) ?? 0} bar` },
          { label: 'Vitesse',  value: `${m.parameters?.speed?.toFixed(0) ?? 0} rpm` },
          { label: 'Vibration',value: `${m.parameters?.vibration?.toFixed(1) ?? 0}` },
        ].map(({ label, value }) => (
          <div key={label} style={{ background: '#0f1623', borderRadius: 8, padding: '8px 10px' }}>
            <p style={{ fontSize: 10, color: '#4a6080', margin: '0 0 2px', textTransform: 'uppercase' }}>{label}</p>
            <p style={{ fontSize: 14, fontWeight: 700, color: '#cbd5e1', margin: 0, fontFamily: 'monospace' }}>{value}</p>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 8, borderTop: '1px solid #1e2a3a' }}>
        <div style={{ width: 28, height: 28, borderRadius: '50%', background: '#1e40af', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: '#93c5fd', flexShrink: 0 }}>
          {m.workerName?.charAt(0) ?? '?'}
        </div>
        <p style={{ fontSize: 12, color: '#94a3b8', margin: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {m.workerName ?? <span style={{ color: '#f59e0b' }}>Aucun opérateur</span>}
        </p>
      </div>

      <div style={{ display: 'flex', gap: 6 }}>
        <button onClick={() => onControl(m.id, 'STOP')} style={{ flex: 1, background: '#450a0a', border: '1px solid #991b1b', borderRadius: 8, color: '#fca5a5', fontSize: 11, fontWeight: 700, padding: '7px 0', cursor: 'pointer' }}>E-STOP</button>
        <button onClick={() => onControl(m.id, 'RESET')} style={{ flex: 1, background: '#052e16', border: '1px solid #166534', borderRadius: 8, color: '#86efac', fontSize: 11, fontWeight: 700, padding: '7px 0', cursor: 'pointer' }}>RESET</button>
        <button onClick={() => onControl(m.id, 'MAINTENANCE')} style={{ flex: 1, background: '#1c1400', border: '1px solid #92400e', borderRadius: 8, color: '#fcd34d', fontSize: 11, fontWeight: 700, padding: '7px 0', cursor: 'pointer' }}>MAINT.</button>
      </div>
    </div>
  );
}

export const SupervisionDashboard: React.FC<{
  externalMachines?: Machine[];
  externalAlerts?:   Alert[];
  externalWorkers?:  UserProfile[];
}> = ({ externalMachines, externalAlerts, externalWorkers }) => {
  const [tab,      setTab]      = useState<'OVERVIEW' | 'CONTROL' | 'WORKERS'>('OVERVIEW');
  const [machines, setMachines] = useState<Machine[]>(externalMachines ?? []);
  const [alerts,   setAlerts]   = useState<Alert[]>(externalAlerts ?? []);
  const [workers,  setWorkers]  = useState<UserProfile[]>(externalWorkers ?? []);
  const [editingThresholds,  setEditingThresholds]  = useState<string | null>(null);
  const [tempThresholds,     setTempThresholds]     = useState<MachineThresholds | null>(null);
  const [showAddMachine,     setShowAddMachine]     = useState(false);
  const [changingRole,       setChangingRole]       = useState<string | null>(null);
  const [chartTimeRange,     setChartTimeRange]     = useState('8h');
  const [chartMachineFilter, setChartMachineFilter] = useState('ALL');
  const [newMachine, setNewMachine] = useState({ name: '', type: '', location: '' });

  useEffect(() => { if (externalMachines) setMachines(externalMachines); }, [externalMachines]);
  useEffect(() => { if (externalAlerts)   setAlerts(externalAlerts);     }, [externalAlerts]);
  useEffect(() => { if (externalWorkers)  setWorkers(externalWorkers);   }, [externalWorkers]);

  useEffect(() => {
    if (externalMachines && externalAlerts && externalWorkers) return;
    const uM = onSnapshot(query(collection(db, 'machines')), snap => setMachines(snap.docs.map(d => ({ ...d.data(), id: d.id } as Machine))), err => handleFirestoreError(err, OperationType.LIST, 'machines'));
    const uA = onSnapshot(query(collection(db, 'alerts'), orderBy('timestamp', 'desc'), limit(20)), snap => setAlerts(snap.docs.map(d => ({ ...d.data(), id: d.id } as Alert))), err => handleFirestoreError(err, OperationType.LIST, 'alerts'));
    const uW = onSnapshot(query(collection(db, 'users')), snap => setWorkers(snap.docs.map(d => d.data() as UserProfile)), err => handleFirestoreError(err, OperationType.LIST, 'users'));
    return () => { uM(); uA(); uW(); };
  }, []);

  const handleControl = async (machineId: string, action: 'STOP' | 'RESET' | 'MAINTENANCE') => {
    const m = machines.find(x => x.id === machineId);
    if (!m) return;
    const labels = { STOP: "d'urgence", RESET: 'remise en service', MAINTENANCE: 'mise en maintenance' };
    if (!window.confirm(`Confirmer ${labels[action]} de ${m.name} ?`)) return;
    try {
      const user = auth.currentUser;
      if (!user) return;
      const token = await user.getIdToken();
      await fetch('/api/admin/control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ machineId, action }),
      });
    } catch (err) { handleFirestoreError(err, OperationType.UPDATE, `machines/${machineId}`); }
  };

  const handleUpdateThresholds = async (machineId: string) => {
    if (!tempThresholds) return;
    try {
      const user = auth.currentUser;
      if (!user) return;
      const token = await user.getIdToken();
      await fetch('/api/admin/thresholds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ machineId, maxTemperature: tempThresholds.maxTemperature, maxSpeed: tempThresholds.maxSpeed }),
      });
      setEditingThresholds(null);
    } catch (err) { handleFirestoreError(err, OperationType.UPDATE, `machines/${machineId}`); }
  };

  const handleAddMachine = async () => {
    if (!newMachine.name.trim() || !newMachine.type.trim()) return;
    try {
      const user = auth.currentUser;
      if (!user) return;
      const token = await user.getIdToken();

      const res = await fetch('/api/admin/machines', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(newMachine)
      });
      if (!res.ok) throw new Error('Failed to add machine');
      setShowAddMachine(false);
      setNewMachine({ name: '', type: '', location: '' });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'machines');
    }
  };

  const handleDeleteMachine = async (machineId: string, machineName: string) => {
    if (!window.confirm(`⚠️ DELETE MACHINE: Are you sure you want to permanently remove "${machineName}" (${machineId})?`)) return;
    try {
      const user = auth.currentUser;
      if (!user) return;
      const token = await user.getIdToken();

      const res = await fetch(`/api/admin/machines/${machineId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to delete machine');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `machines/${machineId}`);
    }
  };

  const handleRoleChange = async (workerId: string, role: string) => {
    await updateDoc(doc(db, 'users', workerId), { role, updatedAt: serverTimestamp() });
    setChangingRole(null);
  };

  const throughputData = useMemo(() => {
    const n = chartTimeRange === '7d' ? 7 : chartTimeRange === '24h' ? 24 : 12;
    return Array.from({ length: n }, (_, i) => ({ t: chartTimeRange === '7d' ? `J${i+1}` : `${i}h`, v: 1180 + Math.round(Math.random() * 120) }));
  }, [chartTimeRange]);

  const normal   = machines.filter(m => m.status === 'NORMAL').length;
  const errCount = machines.filter(m => m.status === 'ERROR').length;
  const stopped  = machines.filter(m => m.status === 'STOPPED').length;
  const maint    = machines.filter(m => m.status === 'MAINTENANCE').length;
  const newAlerts= alerts.filter(a => !a.isRead && a.status === 'NEW').length;

  const tabs: Array<'OVERVIEW' | 'CONTROL' | 'WORKERS'> = ['OVERVIEW', 'CONTROL', 'WORKERS'];

  return (
    <div style={{ padding: '24px', background: '#0a1120', minHeight: '100%', fontFamily: "'Inter', system-ui, sans-serif" }}>

      {/* Tab bar */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 24, background: '#0f1623', border: '1px solid #1e2a3a', borderRadius: 12, padding: 4, width: 'fit-content' }}>
        {tabs.map(t => (
          <button key={t} onClick={() => setTab(t)} style={{
            padding: '8px 20px', borderRadius: 9, fontSize: 13, fontWeight: 600,
            background: tab === t ? '#1d4ed8' : 'transparent',
            color: tab === t ? '#fff' : '#64748b',
            border: 'none', cursor: 'pointer', transition: 'all .15s',
            display: 'flex', alignItems: 'center', gap: 6,
          }}>
            {t === 'OVERVIEW' && <BarChart2 size={14} />}
            {t === 'CONTROL'  && <Settings size={14} />}
            {t === 'WORKERS'  && <Users size={14} />}
            {t}
          </button>
        ))}
      </div>

      {/* ─── OVERVIEW ─── */}
      {tab === 'OVERVIEW' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          {/* KPIs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
            <KpiCard label="Machines actives"   value={normal}   sub={`${errCount} en erreur`}   color="#22c55e" />
            <KpiCard label="Alertes nouvelles"  value={newAlerts} sub="à traiter"                color="#ef4444" />
            <KpiCard label="En maintenance"     value={maint}    sub={`${stopped} arrêtées`}    color="#f59e0b" />
            <KpiCard label="Opérateurs en ligne" value={workers.filter(w => w.isOnline).length} sub={`/ ${workers.length} total`} color="#3b82f6" />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
            {/* Machine status grid */}
            <div style={S.card}>
              <p style={{ fontSize: 11, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.1em', margin: '0 0 16px', fontWeight: 600 }}>État des machines</p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                {machines.map(m => {
                  const sc = statusColor(m.status);
                  return (
                    <div key={m.id} style={{ background: '#0f1623', borderRadius: 10, padding: 14, border: `1px solid ${sc.border}` }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                        <span style={{ fontSize: 12, color: '#94a3b8', fontFamily: 'monospace' }}>{m.id}</span>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: sc.text, display: 'inline-block', marginTop: 3 }} />
                      </div>
                      <p style={{ fontSize: 13, fontWeight: 600, color: '#e2e8f0', margin: '0 0 6px', fontSize: 12 }}>{m.name}</p>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                        <span style={{ color: '#4a6080' }}>{m.parameters?.temperature?.toFixed(1)}°C</span>
                        <span style={{ color: sc.text, fontWeight: 700 }}>{m.status}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Alerts list */}
            <div style={S.card}>
              <p style={{ fontSize: 11, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.1em', margin: '0 0 16px', fontWeight: 600 }}>Alertes récentes</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {alerts.length === 0 && <p style={{ color: '#4a6080', fontSize: 13 }}>Aucune alerte.</p>}
                {alerts.slice(0, 8).map((a, i) => {
                  const isCrit = a.type === 'CRITICAL' || a.type === 'SECURITY';
                  const isWarn = a.type === 'WARNING';
                  const color  = isCrit ? '#ef4444' : isWarn ? '#f59e0b' : '#22c55e';
                  return (
                    <div key={a.id ?? i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', paddingBottom: 10, borderBottom: '1px solid #1e2a3a' }}>
                      <div style={{ width: 8, height: 8, borderRadius: '50%', background: color, marginTop: 5, flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ fontSize: 12, color: '#cbd5e1', margin: '0 0 2px', lineHeight: 1.4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.message}</p>
                        <p style={{ fontSize: 10, color: '#4a6080', margin: 0, fontFamily: 'monospace' }}>
                          {a.timestamp?.toDate ? format(a.timestamp.toDate(), 'HH:mm:ss') : '—'}
                        </p>
                      </div>
                      <span style={{ fontSize: 10, color, background: color + '20', borderRadius: 4, padding: '2px 6px', fontWeight: 700, flexShrink: 0 }}>{a.type}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Throughput chart */}
          <div style={S.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <p style={{ fontSize: 11, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.1em', margin: 0, fontWeight: 600 }}>Cadence de production (pcs/h)</p>
              <div style={{ display: 'flex', gap: 8 }}>
                {['8h', '24h', '7d'].map(r => (
                  <button key={r} onClick={() => setChartTimeRange(r)} style={{
                    padding: '4px 12px', borderRadius: 6, fontSize: 11, fontWeight: 600,
                    background: chartTimeRange === r ? '#1d4ed8' : '#0f1623',
                    color: chartTimeRange === r ? '#fff' : '#64748b',
                    border: '1px solid ' + (chartTimeRange === r ? '#1d4ed8' : '#1e2a3a'),
                    cursor: 'pointer',
                  }}>{r}</button>
                ))}
              </div>
            </div>
            <div style={{ height: 200 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={throughputData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#1e2a3a" />
                  <XAxis dataKey="t" tick={{ fontSize: 10, fill: '#4a6080' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[1100, 1320]} tick={{ fontSize: 10, fill: '#4a6080' }} axisLine={false} tickLine={false} width={42} />
                  <Line type="monotone" dataKey="v" stroke="#3b82f6" strokeWidth={2} dot={{ r: 3, fill: '#3b82f6', strokeWidth: 0 }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* ─── CONTROL ─── */}
      {tab === 'CONTROL' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h2 style={{ fontSize: 16, fontWeight: 700, color: '#e2e8f0', margin: 0 }}>Panneau de contrôle</h2>
              <p style={{ fontSize: 12, color: '#64748b', margin: '4px 0 0' }}>Commandes à distance et gestion des seuils</p>
            </div>
            <button onClick={() => setShowAddMachine(true)} style={{
              display: 'flex', alignItems: 'center', gap: 6,
              background: '#1d4ed8', border: 'none', borderRadius: 10,
              color: '#fff', fontSize: 13, fontWeight: 600, padding: '9px 18px', cursor: 'pointer',
            }}>
              <Plus size={15} /> Ajouter machine
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
            {machines.map(m => (
              <div key={m.id} style={{ position: 'relative' }}>
                {editingThresholds === m.id && tempThresholds && (
                  <div style={{ position: 'absolute', inset: 0, background: '#131f2eee', borderRadius: 12, zIndex: 10, padding: 20, display: 'flex', flexDirection: 'column', gap: 14, backdropFilter: 'blur(4px)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <p style={{ fontSize: 14, fontWeight: 700, color: '#e2e8f0', margin: 0 }}>Seuils — {m.name}</p>
                      <button onClick={() => setEditingThresholds(null)} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}><X size={16} /></button>
                    </div>
                    {[{ key: 'maxTemperature', label: 'Temp max (°C)' }, { key: 'maxSpeed', label: 'Vitesse max (rpm)' }].map(({ key, label }) => (
                      <div key={key}>
                        <label style={{ fontSize: 11, color: '#64748b', display: 'block', marginBottom: 6 }}>{label}</label>
                        <input type="number" value={(tempThresholds as any)[key]} onChange={e => setTempThresholds({ ...tempThresholds, [key]: +e.target.value })}
                          style={{ width: '100%', background: '#0f1623', border: '1px solid #1e2a3a', borderRadius: 8, padding: '8px 12px', color: '#e2e8f0', fontSize: 13, outline: 'none' }} />
                      </div>
                    ))}
                    <button onClick={() => handleUpdateThresholds(m.id)} style={{ background: '#1d4ed8', border: 'none', borderRadius: 8, color: '#fff', fontSize: 13, fontWeight: 700, padding: '10px 0', cursor: 'pointer', marginTop: 'auto' }}>
                      Enregistrer
                    </button>
                  </div>
                )}
                <div style={{ ...S.cardSm, position: 'relative' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
                    <div>
                      <p style={{ fontSize: 11, color: '#64748b', margin: '0 0 2px', fontFamily: 'monospace' }}>{m.id}</p>
                      <p style={{ fontSize: 15, fontWeight: 700, color: '#e2e8f0', margin: 0 }}>{m.name}</p>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <span style={{ ...S.badge, background: statusColor(m.status).bg, color: statusColor(m.status).text, border: `1px solid ${statusColor(m.status).border}` }}>{m.status}</span>
                      <button onClick={() => handleDeleteMachine(m.id, m.name)}
                        style={{ background: '#0f1623', border: '1px solid #1e2a3a', borderRadius: 6, padding: '4px 6px', cursor: 'pointer', color: '#ef4444' }}
                        title="Supprimer machine">
                        <Trash2 size={13} />
                      </button>
                      <button onClick={() => { setEditingThresholds(m.id); setTempThresholds(m.thresholds ?? { maxTemperature: 100, maxPressure: 10, maxSpeed: 5000, maxVibration: 100 }); }}
                        style={{ background: '#0f1623', border: '1px solid #1e2a3a', borderRadius: 6, padding: '4px 6px', cursor: 'pointer', color: '#64748b' }}>
                        <Sliders size={13} />
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
                    {[
                      { icon: <Thermometer size={12}/>, label: 'Temp',    val: `${m.parameters?.temperature?.toFixed(1)}°C`, warn: m.parameters?.temperature > (m.thresholds?.maxTemperature ?? 100) },
                      { icon: <Gauge size={12}/>,       label: 'Pression', val: `${m.parameters?.pressure?.toFixed(1)} bar`, warn: m.parameters?.pressure > (m.thresholds?.maxPressure ?? 10) },
                      { icon: <Activity size={12}/>,    label: 'Vitesse',  val: `${m.parameters?.speed?.toFixed(0)} rpm`,   warn: false },
                      { icon: <Zap size={12}/>,         label: 'Vibration',val: `${m.parameters?.vibration?.toFixed(1)}`,   warn: false },
                    ].map(({ icon, label, val, warn }) => (
                      <div key={label} style={{ background: warn ? '#2d0a0a' : '#0f1623', border: `1px solid ${warn ? '#991b1b' : '#1e2a3a'}`, borderRadius: 8, padding: '8px 10px', display: 'flex', gap: 6, alignItems: 'center' }}>
                        <span style={{ color: warn ? '#ef4444' : '#4a6080' }}>{icon}</span>
                        <div>
                          <p style={{ fontSize: 9, color: '#4a6080', margin: 0, textTransform: 'uppercase' }}>{label}</p>
                          <p style={{ fontSize: 13, fontWeight: 700, color: warn ? '#ef4444' : '#cbd5e1', margin: 0, fontFamily: 'monospace' }}>{val}</p>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingBottom: 12, borderBottom: '1px solid #1e2a3a', marginBottom: 12 }}>
                    <div style={{ width: 26, height: 26, borderRadius: '50%', background: '#1e40af', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: '#93c5fd' }}>
                      {m.workerName?.charAt(0) ?? '?'}
                    </div>
                    <p style={{ fontSize: 12, color: '#94a3b8', margin: 0 }}>{m.workerName ?? <span style={{ color: '#f59e0b' }}>Aucun opérateur</span>}</p>
                  </div>

                  <div style={{ display: 'flex', gap: 6 }}>
                    <button onClick={() => handleControl(m.id, 'STOP')} style={{ flex: 1, background: '#450a0a', border: '1px solid #991b1b', borderRadius: 8, color: '#fca5a5', fontSize: 11, fontWeight: 700, padding: '8px 0', cursor: 'pointer' }}>E-STOP</button>
                    <button onClick={() => handleControl(m.id, 'RESET')} style={{ flex: 1, background: '#052e16', border: '1px solid #166534', borderRadius: 8, color: '#86efac', fontSize: 11, fontWeight: 700, padding: '8px 0', cursor: 'pointer' }}>RESET</button>
                    <button onClick={() => handleControl(m.id, 'MAINTENANCE')} style={{ flex: 1, background: '#1c1400', border: '1px solid #92400e', borderRadius: 8, color: '#fcd34d', fontSize: 11, fontWeight: 700, padding: '8px 0', cursor: 'pointer' }}>MAINT.</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ─── WORKERS ─── */}
      {tab === 'WORKERS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: '#e2e8f0', margin: 0 }}>Opérateurs</h2>
            <p style={{ fontSize: 12, color: '#64748b', margin: '4px 0 0' }}>Présence en temps réel et gestion des rôles</p>
          </div>

          {/* summary row */}
          <div style={{ display: 'flex', gap: 12 }}>
            {[
              { label: 'En ligne', value: workers.filter(w => w.isOnline).length, color: '#22c55e' },
              { label: 'Hors ligne', value: workers.filter(w => !w.isOnline).length, color: '#64748b' },
              { label: 'Total', value: workers.length, color: '#3b82f6' },
            ].map(({ label, value, color }) => (
              <div key={label} style={{ background: '#131f2e', border: '1px solid #1e2a3a', borderRadius: 10, padding: '12px 20px', display: 'flex', gap: 12, alignItems: 'center' }}>
                <span style={{ fontSize: 24, fontWeight: 800, color }}>{value}</span>
                <span style={{ fontSize: 12, color: '#64748b' }}>{label}</span>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14 }}>
            {workers.map(w => (
              <div key={w.uid} style={{ ...S.cardSm, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  <div style={{
                    width: 42, height: 42, borderRadius: 10,
                    background: w.isOnline ? '#052e16' : '#1e2a3a',
                    border: `1px solid ${w.isOnline ? '#166534' : '#334155'}`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 18, fontWeight: 800, color: w.isOnline ? '#22c55e' : '#64748b',
                  }}>{w.name.charAt(0)}</div>
                  <div style={{ flex: 1 }}>
                    <p style={{ fontSize: 14, fontWeight: 700, color: '#e2e8f0', margin: 0 }}>{w.name}</p>
                    <p style={{ fontSize: 11, color: '#64748b', margin: 0, fontFamily: 'monospace' }}>{w.code}</p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: w.isOnline ? '#22c55e' : '#64748b' }}>
                    <div style={{ width: 7, height: 7, borderRadius: '50%', background: w.isOnline ? '#22c55e' : '#64748b' }} />
                    {w.isOnline ? 'En ligne' : 'Hors ligne'}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {[
                    { label: 'Qualification', value: w.qualification },
                    { label: 'Dernière activité', value: w.lastActive?.toDate ? format(w.lastActive.toDate(), 'HH:mm') : '—' },
                  ].map(({ label, value }) => (
                    <div key={label} style={{ background: '#0f1623', borderRadius: 8, padding: '8px 10px' }}>
                      <p style={{ fontSize: 10, color: '#4a6080', margin: '0 0 2px', textTransform: 'uppercase' }}>{label}</p>
                      <p style={{ fontSize: 13, fontWeight: 600, color: '#cbd5e1', margin: 0 }}>{value}</p>
                    </div>
                  ))}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, borderTop: '1px solid #1e2a3a' }}>
                  <span style={{ fontSize: 11, color: '#64748b' }}>Rôle</span>
                  {changingRole === w.uid ? (
                    <select value={w.role} onChange={e => handleRoleChange(w.uid, e.target.value)} onBlur={() => setChangingRole(null)}
                      style={{ background: '#0f1623', border: '1px solid #1e2a3a', borderRadius: 6, color: '#e2e8f0', fontSize: 12, padding: '4px 8px', outline: 'none', cursor: 'pointer' }}>
                      <option value="worker">WORKER</option>
                      <option value="supervisor">SUPERVISOR</option>
                      <option value="admin">ADMIN</option>
                    </select>
                  ) : (
                    <button onClick={() => setChangingRole(w.uid)} style={{
                      background: '#1e2a3a', border: '1px solid #2a3a50', borderRadius: 6,
                      color: '#93c5fd', fontSize: 11, fontWeight: 700, padding: '4px 10px', cursor: 'pointer',
                    }}>
                      {(w.role ?? 'worker').toUpperCase()}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add machine modal */}
      {showAddMachine && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: '#0f1623', border: '1px solid #1e2a3a', borderRadius: 16, padding: 28, width: 400, maxWidth: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 20 }}>
              <p style={{ fontSize: 16, fontWeight: 700, color: '#e2e8f0', margin: 0 }}>Ajouter une machine</p>
              <button onClick={() => setShowAddMachine(false)} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {[{ key: 'name', label: 'Nom' }, { key: 'type', label: 'Type' }, { key: 'location', label: 'Emplacement' }].map(({ key, label }) => (
                <div key={key}>
                  <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 6 }}>{label}</label>
                  <input value={(newMachine as any)[key]} onChange={e => setNewMachine({ ...newMachine, [key]: e.target.value })}
                    style={{ width: '100%', background: '#131f2e', border: '1px solid #1e2a3a', borderRadius: 8, padding: '10px 12px', color: '#e2e8f0', fontSize: 13, outline: 'none' }} />
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 22 }}>
              <button onClick={() => setShowAddMachine(false)} style={{ flex: 1, background: '#131f2e', border: '1px solid #1e2a3a', borderRadius: 9, color: '#94a3b8', fontSize: 13, fontWeight: 600, padding: '10px 0', cursor: 'pointer' }}>Annuler</button>
              <button onClick={handleAddMachine} style={{ flex: 1, background: '#1d4ed8', border: 'none', borderRadius: 9, color: '#fff', fontSize: 13, fontWeight: 700, padding: '10px 0', cursor: 'pointer' }}>Enregistrer</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
