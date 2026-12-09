import React, { useState, useEffect } from 'react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { collection, onSnapshot, query, addDoc, serverTimestamp } from 'firebase/firestore';
import { Machine, UserProfile, OPERATION_CODES } from '../types';
import { Check, X, Delete, Cpu, AlertTriangle, CheckCircle } from 'lucide-react';

interface MachinePanelProps { user: UserProfile; }

const statusColor = (s: string) => ({
  NORMAL:      '#22c55e',
  STOPPED:     '#60a5fa',
  MAINTENANCE: '#f59e0b',
  ERROR:       '#ef4444',
}[s] ?? '#94a3b8');

export const MachinePanel: React.FC<MachinePanelProps> = ({ user }) => {
  const [machines,      setMachines]      = useState<Machine[]>([]);
  const [selected,      setSelected]      = useState<Machine | null>(null);
  const [inputCode,     setInputCode]     = useState('');
  const [step,          setStep]          = useState<'AUTH' | 'OP' | 'CONFIRM' | 'SUCCESS' | 'ERROR'>('AUTH');
  const [selectedOp,    setSelectedOp]    = useState<number | null>(null);
  const [message,       setMessage]       = useState('Saisir votre code ouvrier');
  const iotApiKey = (import.meta as any).env?.VITE_IOT_API_KEY ?? '';

  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'machines')),
      snap => setMachines(snap.docs.map(d => ({ ...d.data(), id: d.id } as Machine))),
      err  => handleFirestoreError(err, OperationType.LIST, 'machines'),
    );
    return unsub;
  }, []);

  const press = (key: string) => {
    if (key === 'CLR')  { setInputCode(''); return; }
    if (key === 'CAN')  { reset(); return; }
    if (key === 'OK')   { validate(); return; }
    if (inputCode.length < 6) setInputCode(p => p + key);
    else setMessage('Maximum 6 caractères');
  };

  const reset = () => {
    setInputCode(''); setStep('AUTH'); setSelectedOp(null);
    setMessage('Saisir votre code ouvrier');
  };

  const validate = async () => {
    if (step === 'AUTH') {
      if (!inputCode) { setMessage('Entrez votre code'); return; }
      if (inputCode === user.code) { setStep('OP'); setInputCode(''); setMessage('Code opération (0 – 11)'); }
      else { setMessage('Code incorrect — réessayez'); setInputCode(''); }
      return;
    }
    if (step === 'OP') {
      const op = parseInt(inputCode);
      if (isNaN(op) || op < 0 || op > 11) { setMessage('Code invalide (0 – 11)'); setInputCode(''); return; }
      setSelectedOp(op); setStep('CONFIRM'); setInputCode('');
      setMessage(`Confirmer opération ${op} : ${OPERATION_CODES[op]?.label ?? ''} ?`);
      return;
    }
    if (step === 'CONFIRM') {
      if (!selected) { setMessage('Sélectionnez une machine'); return; }
      if (selectedOp === null) { setMessage('Erreur — code absent'); return; }
      try {
        await addDoc(collection(db, 'operations'), {
          workerId: user.code, machineId: selected.id,
          operationCode: selectedOp, timestamp: serverTimestamp(),
        });

        let newStatus: Machine['status'] = 'NORMAL';
        if ([3, 4, 5].includes(selectedOp))  newStatus = 'ERROR';
        if ([8, 11].includes(selectedOp))    newStatus = 'MAINTENANCE';
        if (selectedOp === 0)                newStatus = 'STOPPED';

        await fetch('/api/iot/data', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${iotApiKey}` },
          body: JSON.stringify({ machineId: selected.id, status: newStatus, parameters: selected.parameters, workerId: user.uid, workerName: user.name }),
        });
        await fetch('/api/iot/worker-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${iotApiKey}` },
          body: JSON.stringify({ workerUid: user.uid, isOnline: true, name: user.name, qualification: user.qualification }),
        });

        setStep('SUCCESS'); setMessage('Opération enregistrée');
        setTimeout(reset, 2200);
      } catch (err) {
        setStep('ERROR'); setMessage("Erreur d'enregistrement");
        console.error(err);
        setTimeout(reset, 2000);
      }
    }
  };

  const displayValue = step === 'AUTH'
    ? '●'.repeat(inputCode.length)
    : step === 'CONFIRM'
    ? (selectedOp !== null ? String(selectedOp) : '')
    : inputCode;

  return (
    <div style={{ display: 'flex', gap: 28, padding: 28, minHeight: '100%', background: '#0a1120', fontFamily: "'Inter', system-ui, sans-serif", alignItems: 'flex-start' }}>

      {/* ─── Left: machine list ─── */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 11, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.12em', margin: '0 0 16px', fontWeight: 600 }}>
          Sélection machine — {machines.length} disponibles
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {machines.map(m => {
            const isSel = selected?.id === m.id;
            const sc = statusColor(m.status);
            return (
              <button key={m.id} onClick={() => setSelected(m)} style={{
                background: isSel ? '#0f2747' : '#0f1623',
                border: `1px solid ${isSel ? '#1d4ed8' : '#1e2a3a'}`,
                borderRadius: 12, padding: '14px 18px',
                cursor: 'pointer', textAlign: 'left', width: '100%',
                transition: 'all .15s', outline: 'none',
                boxShadow: isSel ? '0 0 0 2px #1d4ed8' : 'none',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <p style={{ fontSize: 14, fontWeight: 700, color: isSel ? '#60a5fa' : '#e2e8f0', margin: '0 0 3px' }}>{m.name}</p>
                    <p style={{ fontSize: 11, color: '#4a6080', margin: 0, fontFamily: 'monospace' }}>{m.id} · {m.location}</p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {m.workerName && (
                      <span style={{ fontSize: 11, color: '#94a3b8', background: '#1e2a3a', padding: '3px 8px', borderRadius: 6 }}>
                        {m.workerName}
                      </span>
                    )}
                    <span style={{
                      fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 8,
                      color: sc, background: sc + '20', border: `1px solid ${sc}40`,
                    }}>{m.status}</span>
                  </div>
                </div>
                {isSel && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginTop: 12 }}>
                    {[
                      { label: 'Temp', value: `${m.parameters?.temperature?.toFixed(1) ?? 0}°C` },
                      { label: 'Press', value: `${m.parameters?.pressure?.toFixed(1) ?? 0} bar` },
                      { label: 'Vitesse', value: `${m.parameters?.speed?.toFixed(0) ?? 0} rpm` },
                      { label: 'Vibration', value: `${m.parameters?.vibration?.toFixed(1) ?? 0}` },
                    ].map(({ label, value }) => (
                      <div key={label} style={{ background: '#131f2e', borderRadius: 8, padding: '6px 10px' }}>
                        <p style={{ fontSize: 9, color: '#4a6080', margin: 0, textTransform: 'uppercase' }}>{label}</p>
                        <p style={{ fontSize: 12, fontWeight: 700, color: '#cbd5e1', margin: 0, fontFamily: 'monospace' }}>{value}</p>
                      </div>
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Op-code reference */}
        <div style={{ marginTop: 24, background: '#0f1623', border: '1px solid #1e2a3a', borderRadius: 12, padding: 18 }}>
          <p style={{ fontSize: 11, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.1em', margin: '0 0 14px', fontWeight: 600 }}>Codes d'opération</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {OPERATION_CODES.map(op => (
              <div key={op.code} style={{
                background: selectedOp === op.code ? '#0f2747' : '#131f2e',
                border: `1px solid ${selectedOp === op.code ? '#1d4ed8' : '#1e2a3a'}`,
                borderRadius: 8, padding: '7px 10px', display: 'flex', gap: 8, alignItems: 'center',
              }}>
                <span style={{ fontSize: 16, fontWeight: 800, color: '#3b82f6', fontFamily: 'monospace', lineHeight: 1 }}>{op.code}</span>
                <span style={{ fontSize: 10, color: '#94a3b8', lineHeight: 1.3 }}>{op.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ─── Right: industrial keypad ─── */}
      <div style={{ width: 340, flexShrink: 0 }}>
        <div style={{ background: '#060e1a', border: '2px solid #1e2a3a', borderRadius: 24, padding: 24, boxShadow: '0 20px 60px rgba(0,0,0,.5)' }}>

          {/* LCD Screen */}
          <div style={{ background: '#030e05', border: '2px solid #0a2e0a', borderRadius: 14, padding: 20, marginBottom: 20 }}>
            <p style={{ fontSize: 9, color: '#1a5c1a', textTransform: 'uppercase', letterSpacing: '.2em', margin: '0 0 12px', textAlign: 'center' }}>
              SmartFactory v1.0 · YUCCAINFO
            </p>

            {/* Machine indicator */}
            <div style={{ background: '#050e05', borderRadius: 8, padding: '7px 12px', marginBottom: 12, border: '1px solid #0a2e0a', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 11, color: '#1a5c1a' }}>MACHINE:</span>
              <span style={{ fontSize: 11, fontWeight: 700, color: selected ? '#00ff41' : '#1a5c1a', fontFamily: 'monospace' }}>
                {selected ? selected.id : '- - - - - -'}
              </span>
            </div>

            {/* Status icon */}
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}>
              {step === 'SUCCESS' && <CheckCircle size={28} color="#00ff41" />}
              {step === 'ERROR'   && <AlertTriangle size={28} color="#ff4141" />}
              {step !== 'SUCCESS' && step !== 'ERROR' && (
                <Cpu size={22} color="#1a5c1a" />
              )}
            </div>

            {/* Message */}
            <p style={{ fontSize: 12, color: '#00c032', textAlign: 'center', margin: '0 0 12px', lineHeight: 1.4, minHeight: 34, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {message}
            </p>

            {/* Display */}
            <div style={{ background: '#020a02', borderRadius: 8, padding: '12px 16px', border: '1px solid #0a2e0a', textAlign: 'center', minHeight: 52, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span style={{ fontSize: 32, fontWeight: 800, color: '#00ff41', fontFamily: 'monospace', letterSpacing: '0.25em' }}>
                {displayValue || '\u00a0'}
                <span style={{ animation: 'pulse-dot 1s ease-in-out infinite', opacity: 0.6 }}>_</span>
              </span>
            </div>

            {/* Step indicator */}
            <div style={{ display: 'flex', gap: 6, justifyContent: 'center', marginTop: 12 }}>
              {(['AUTH', 'OP', 'CONFIRM'] as const).map(s => (
                <div key={s} style={{ height: 3, flex: 1, borderRadius: 2, background: step === s || (step === 'SUCCESS' && s === 'CONFIRM') ? '#00ff41' : '#0a2e0a' }} />
              ))}
            </div>
          </div>

          {/* Keys */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
            {[7, 8, 9, 4, 5, 6, 1, 2, 3].map(n => (
              <button key={n} onClick={() => press(String(n))} style={{
                height: 52, background: '#111827', border: '1px solid #1f2937',
                borderRadius: 10, color: '#e2e8f0', fontSize: 20, fontWeight: 700,
                cursor: 'pointer', transition: 'all .08s', fontFamily: 'monospace',
                boxShadow: '0 3px 0 #000',
              }}
                onMouseDown={e => (e.currentTarget.style.transform = 'translateY(2px)', e.currentTarget.style.boxShadow = 'none')}
                onMouseUp={e => (e.currentTarget.style.transform = '', e.currentTarget.style.boxShadow = '0 3px 0 #000')}
              >{n}</button>
            ))}

            <button onClick={() => press('CLR')} style={{
              height: 52, background: '#1c1400', border: '1px solid #78350f',
              borderRadius: 10, color: '#f59e0b', fontSize: 13, fontWeight: 700,
              cursor: 'pointer', boxShadow: '0 3px 0 #000',
            }}>CLR</button>
            <button onClick={() => press('0')} style={{
              height: 52, background: '#111827', border: '1px solid #1f2937',
              borderRadius: 10, color: '#e2e8f0', fontSize: 20, fontWeight: 700,
              cursor: 'pointer', fontFamily: 'monospace', boxShadow: '0 3px 0 #000',
            }}>0</button>
            <button onClick={() => press('CAN')} style={{
              height: 52, background: '#1c0a0a', border: '1px solid #7f1d1d',
              borderRadius: 10, color: '#f87171', fontSize: 11, fontWeight: 700,
              cursor: 'pointer', boxShadow: '0 3px 0 #000',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4,
            }}><X size={14} />ANN.</button>
          </div>

          {/* Validate */}
          <button onClick={() => press('OK')} style={{
            marginTop: 10, width: '100%', height: 52, background: '#052e16',
            border: '2px solid #166534', borderRadius: 12, color: '#22c55e',
            fontSize: 15, fontWeight: 800, cursor: 'pointer', display: 'flex',
            alignItems: 'center', justifyContent: 'center', gap: 8, letterSpacing: '0.05em',
            boxShadow: '0 3px 0 #000',
          }}>
            <Check size={18} /> VALIDER
          </button>

          {/* Status pills */}
          <div style={{ marginTop: 16, display: 'flex', gap: 8 }}>
            {[
              { label: 'POWER', color: '#22c55e' },
              { label: 'AUTH', color: step !== 'AUTH' ? '#22c55e' : '#4a6080' },
              { label: 'OP', color: ['CONFIRM', 'SUCCESS'].includes(step) ? '#22c55e' : '#4a6080' },
            ].map(({ label, color }) => (
              <div key={label} style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, background: '#060e1a', borderRadius: 6, padding: '5px 0' }}>
                <div style={{ width: 6, height: 6, borderRadius: '50%', background: color }} />
                <span style={{ fontSize: 9, color, fontFamily: 'monospace', fontWeight: 700 }}>{label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
