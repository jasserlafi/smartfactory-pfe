import React, { useState, useEffect } from 'react';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { onAuthStateChanged, User as FirebaseUser, signOut } from 'firebase/auth';
import { UserProfile, Machine, Alert } from './types';
import { collection, onSnapshot, query, orderBy, limit, doc, getDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { Auth } from './components/Auth';
import { ProfileSetup } from './components/ProfileSetup';
import { MachinePanel } from './components/MachinePanel';
import { SupervisionDashboard } from './components/SupervisionDashboard';
import { IoTSimulator } from './components/IoTSimulator';
import { RealTimeAlerts } from './components/RealTimeAlerts';
import { AIAnalyst } from './components/AIAnalyst';
import { socket } from './socket';
import {
  LogOut, LayoutDashboard, Cpu, Factory, AlertCircle,
  Bot, Bell, Settings, ChevronRight,
} from 'lucide-react';
import { cn } from './lib/utils';

function useTime() {
  const [t, setT] = useState(new Date());
  useEffect(() => { const id = setInterval(() => setT(new Date()), 1000); return () => clearInterval(id); }, []);
  return t.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export default function App() {
  const [user,       setUser]       = useState<FirebaseUser | null>(null);
  const [profile,    setProfile]    = useState<UserProfile | null>(null);
  const [loading,    setLoading]    = useState(true);
  const [view,       setView]       = useState<'WORKER' | 'ADMIN'>('WORKER');
  const [error,      setError]      = useState<string | null>(null);
  const [showAIChat, setShowAIChat] = useState(false);
  const [machines,   setMachines]   = useState<Machine[]>([]);
  const [alerts,     setAlerts]     = useState<Alert[]>([]);
  const [workers,    setWorkers]    = useState<UserProfile[]>([]);
  const time = useTime();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          const docRef  = doc(db, 'users', firebaseUser.uid);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            const profileData = docSnap.data() as UserProfile;
            setProfile(profileData);
            await updateDoc(docRef, { isOnline: true, lastActive: serverTimestamp() });
            if (profileData.role === 'admin' || profileData.role === 'supervisor') setView('ADMIN');
          }
        } catch (err) {
          console.error('Error fetching profile:', err);
          handleFirestoreError(err, OperationType.WRITE, 'users');
        }
      } else {
        setProfile(null);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;
    if ((profile?.role as any) === 'worker' && view === 'WORKER') return;

    const fetchInitialData = async () => {
      try {
        const token = await user.getIdToken();
        const headers = { 'Authorization': `Bearer ${token}` };
        const [mRes, aRes, wRes] = await Promise.all([
          fetch('/api/machines', { headers }),
          fetch('/api/alerts',   { headers }),
          fetch('/api/workers',  { headers }),
        ]);
        if (mRes.ok) setMachines(await mRes.json());
        if (aRes.ok) setAlerts(await aRes.json());
        if (wRes.ok) setWorkers(await wRes.json());
      } catch (err) {
        console.warn('Initial REST fetch failed:', err);
      }
    };
    fetchInitialData();

    const unsubM = onSnapshot(query(collection(db, 'machines')),
      snap => setMachines(snap.docs.map(d => ({ ...d.data(), id: d.id } as Machine))),
      err  => console.warn('Firestore machines:', err.message));

    const unsubA = onSnapshot(query(collection(db, 'alerts'), orderBy('timestamp', 'desc'), limit(20)),
      snap => setAlerts(snap.docs.map(d => ({ ...d.data(), id: d.id } as Alert))),
      err  => console.warn('Firestore alerts:', err.message));

    const unsubW = onSnapshot(query(collection(db, 'users')),
      snap => setWorkers(snap.docs.map(d => d.data() as UserProfile)),
      err  => console.warn('Firestore workers:', err.message));

    const onWorkerStatus  = (d: any) => setWorkers(p => p.map(w => w.uid === d.uid ? { ...w, isOnline: d.isOnline, name: d.name || w.name } as UserProfile : w));
    const onTelemetry     = (d: any) => setMachines(p => p.map(m => m.id === d.machineId ? { ...m, status: d.status, parameters: { ...m.parameters, ...d.parameters }, workerName: d.workerName } as Machine : m));
    const onNewAlert      = (d: any) => setAlerts(p => [d as Alert, ...p].slice(0, 20));
    const onMachineAdded  = (m: Machine) => setMachines(p => p.some(x => x.id === m.id) ? p : [...p, m]);
    const onMachineDeleted = (d: { machineId: string }) => setMachines(p => p.filter(x => x.id !== d.machineId));

    socket.on('worker-status',     onWorkerStatus);
    socket.on('telemetry-update',  onTelemetry);
    socket.on('new-alert',         onNewAlert);
    socket.on('machine-added',     onMachineAdded);
    socket.on('machine-deleted',   onMachineDeleted);

    return () => {
      unsubM(); unsubA(); unsubW();
      socket.off('worker-status', onWorkerStatus);
      socket.off('telemetry-update', onTelemetry);
      socket.off('new-alert', onNewAlert);
      socket.off('machine-added', onMachineAdded);
      socket.off('machine-deleted', onMachineDeleted);
    };
  }, [user, profile, view]);

  useEffect(() => {
    if (!user) return;
    const id = setInterval(async () => {
      try { await updateDoc(doc(db, 'users', user.uid), { isOnline: true, lastActive: serverTimestamp() }); }
      catch { /* silent */ }
    }, 300_000);
    return () => clearInterval(id);
  }, [user]);

  const handleSignOut = async () => {
    if (user) {
      try { await updateDoc(doc(db, 'users', user.uid), { isOnline: false, lastActive: serverTimestamp() }); }
      catch { /* silent */ }
    }
    await signOut(auth).catch(console.error);
  };

  if (loading) return (
    <div className="min-h-screen bg-sf-bg flex items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <div className="w-12 h-12 border-4 border-sf-blue border-t-transparent rounded-full animate-spin" />
        <p className="text-sf-muted text-xs uppercase tracking-widest font-mono animate-pulse">
          Initialisation SmartFactory…
        </p>
      </div>
    </div>
  );

  if (!user)    return <Auth />;
  if (!profile) return <ProfileSetup onComplete={setProfile} />;

  const canAdmin = profile.role === 'admin' || profile.role === 'supervisor';
  const alertCount = alerts.filter(a => a.status === 'NEW' || !a.status).length;
  const errorCount = machines.filter(m => m.status === 'ERROR').length;

  const initials = profile.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: '#0a1120', fontFamily: "'Inter', system-ui, sans-serif", color: '#e2e8f0', overflow: 'hidden' }}>
      <IoTSimulator />
      <RealTimeAlerts user={profile} />

      {/* ── TopBar ── */}
      <header style={{
        background: '#0f1623', borderBottom: '1px solid #1e2a3a',
        padding: '0 24px', height: 56, display: 'flex', alignItems: 'center',
        justifyContent: 'space-between', flexShrink: 0, position: 'sticky', top: 0, zIndex: 100,
      }}>
        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ background: '#1e40af', borderRadius: 8, padding: '6px 8px' }}>
            <Settings size={18} color="#93c5fd" />
          </div>
          <div>
            <span style={{ fontWeight: 800, fontSize: 15, color: '#e2e8f0' }}>
              SMART<span style={{ color: '#3b82f6' }}>FACTORY</span>
            </span>
            <p style={{ fontSize: 10, color: '#475569', margin: 0 }}>Système de Gestion Industrielle — YUCCAINFO</p>
          </div>
        </div>

        {/* Status pills */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#22c55e' }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#22c55e' }} />
            {machines.filter(m => m.status === 'NORMAL').length} en marche
          </div>
          {errorCount > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#ef4444' }}>
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444' }} />
              {errorCount} panne(s)
            </div>
          )}

          {/* View toggle */}
          <div style={{ display: 'flex', background: '#131f2e', border: '1px solid #1e2a3a', borderRadius: 10, padding: 4, gap: 4 }}>
            <button onClick={() => setView('WORKER')} style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '6px 14px', borderRadius: 8, fontSize: 13, fontWeight: 600,
              background: view === 'WORKER' ? '#1d4ed8' : 'transparent',
              color: view === 'WORKER' ? '#fff' : '#64748b',
              border: 'none', cursor: 'pointer', transition: 'all .15s',
            }}>
              <Cpu size={14} /> Panel Machine
            </button>
            {canAdmin && (
              <button onClick={() => setView('ADMIN')} style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '6px 14px', borderRadius: 8, fontSize: 13, fontWeight: 600,
                background: view === 'ADMIN' ? '#1d4ed8' : 'transparent',
                color: view === 'ADMIN' ? '#fff' : '#64748b',
                border: 'none', cursor: 'pointer', transition: 'all .15s',
              }}>
                <LayoutDashboard size={14} /> Supervision
              </button>
            )}
          </div>

          {/* Alerts badge */}
          <div style={{ position: 'relative' }}>
            <Bell size={20} color="#94a3b8" />
            {alertCount > 0 && (
              <span style={{
                position: 'absolute', top: -6, right: -6,
                background: '#ef4444', color: '#fff', borderRadius: '50%',
                fontSize: 9, fontWeight: 700, width: 16, height: 16,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>{alertCount}</span>
            )}
          </div>

          {/* AI button */}
          <button onClick={() => setShowAIChat(!showAIChat)} style={{
            background: showAIChat ? '#1d4ed8' : 'transparent',
            border: '1px solid ' + (showAIChat ? '#1d4ed8' : '#1e2a3a'),
            borderRadius: 8, padding: '6px 8px', cursor: 'pointer',
            color: showAIChat ? '#fff' : '#94a3b8', transition: 'all .15s',
          }} title="AI Analyst">
            <Bot size={18} />
          </button>

          {/* Avatar + name */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 32, height: 32, borderRadius: '50%', background: '#1e40af',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontWeight: 700, color: '#93c5fd', fontSize: 12,
            }}>{initials}</div>
            <div>
              <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: '#e2e8f0' }}>{profile.name}</p>
              <p style={{ margin: 0, fontSize: 10, color: '#64748b', fontFamily: 'monospace' }}>
                {profile.code} · {profile.qualification}
              </p>
            </div>
          </div>

          <span style={{ fontFamily: 'monospace', fontSize: 14, color: '#94a3b8', fontWeight: 600 }}>{time}</span>

          <button onClick={handleSignOut} style={{
            background: 'transparent', border: '1px solid #1e2a3a', borderRadius: 8,
            padding: '6px 8px', color: '#64748b', cursor: 'pointer', transition: 'all .15s',
          }} title="Déconnexion">
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {/* ── Main ── */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        <main style={{ flex: 1, overflowY: 'auto', background: '#0a1120' }}>
          {/* Breadcrumb */}
          <div style={{
            padding: '10px 24px', borderBottom: '1px solid #1e2a3a',
            background: '#0f1623', display: 'flex', alignItems: 'center',
            gap: 8, fontSize: 13, color: '#4a6080',
          }}>
            <span style={{ color: '#3b82f6' }}>SmartFactory</span>
            <ChevronRight size={14} />
            <span style={{ color: '#94a3b8', fontWeight: 600 }}>
              {view === 'WORKER' ? 'Panel Machine' : 'Supervision'}
            </span>
          </div>

          {view === 'WORKER'
            ? <MachinePanel user={profile} />
            : <SupervisionDashboard externalMachines={machines} externalAlerts={alerts} externalWorkers={workers} />
          }
        </main>

        {showAIChat && (
          <AIAnalyst
            onClose={() => setShowAIChat(false)}
            factoryContext={{ machines, alerts, workers }}
          />
        )}
      </div>

      {error && (
        <div style={{
          position: 'fixed', bottom: 24, right: 24, maxWidth: 360,
          background: '#ef4444', color: '#fff', padding: 16, borderRadius: 12,
          boxShadow: '0 8px 32px rgba(0,0,0,.4)', display: 'flex', gap: 12, alignItems: 'flex-start',
        }}>
          <AlertCircle size={20} style={{ flexShrink: 0 }} />
          <div>
            <p style={{ fontWeight: 700, fontSize: 14, margin: 0 }}>Erreur Système</p>
            <p style={{ fontSize: 12, opacity: .9, margin: '4px 0 0' }}>{error}</p>
            <button onClick={() => setError(null)} style={{
              marginTop: 8, fontSize: 10, fontWeight: 700, textDecoration: 'underline',
              background: 'none', border: 'none', color: '#fff', cursor: 'pointer',
            }}>Fermer</button>
          </div>
        </div>
      )}
    </div>
  );
}
