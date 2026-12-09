import React, { useState } from 'react';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { doc, setDoc } from 'firebase/firestore';
import { UserProfile } from '../types';
import { UserPlus, Settings } from 'lucide-react';

const inp: React.CSSProperties = {
  width: '100%', background: '#0f1623', border: '1px solid #1e2a3a',
  borderRadius: 10, padding: '11px 14px', color: '#e2e8f0', fontSize: 14, outline: 'none',
};

export const ProfileSetup: React.FC<{ onComplete: (p: UserProfile) => void }> = ({ onComplete }) => {
  const [code,          setCode]          = useState('');
  const [qualification, setQualification] = useState<'Q1' | 'Q2' | 'Q3'>('Q1');
  const [loading,       setLoading]       = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser) return;
    if (!code.trim() || code.trim().length < 3) { alert('Code minimum 3 caractères'); return; }
    try {
      setLoading(true);
      const u = auth.currentUser;
      const profile: UserProfile = {
        uid: u.uid,
        code: code.toUpperCase(),
        name: u.displayName ?? u.email?.split('@')[0] ?? 'Opérateur',
        qualification,
        role: 'worker',
        email: u.email ?? '',
        isOnline: true,
      };
      await setDoc(doc(db, 'users', u.uid), { ...profile, lastActive: new Date() });
      onComplete(profile);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'users');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', background: '#0a1120', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, fontFamily: "'Inter', system-ui, sans-serif" }}>
      <div style={{ width: '100%', maxWidth: 420 }}>
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div style={{ display: 'inline-flex', background: '#1e40af', borderRadius: 16, padding: '12px 16px', marginBottom: 14 }}>
            <Settings size={28} color="#93c5fd" />
          </div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: '#e2e8f0', margin: 0 }}>
            SMART<span style={{ color: '#3b82f6' }}>FACTORY</span>
          </h1>
        </div>

        <div style={{ background: '#0f1623', border: '1px solid #1e2a3a', borderRadius: 20, padding: 32 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
            <div style={{ background: '#131f2e', borderRadius: 10, padding: 10 }}><UserPlus size={20} color="#3b82f6" /></div>
            <div>
              <h2 style={{ fontSize: 16, fontWeight: 700, color: '#e2e8f0', margin: 0 }}>Configuration du profil</h2>
              <p style={{ fontSize: 12, color: '#64748b', margin: 0 }}>Première connexion — informations requises</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div>
              <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 6, fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Code ouvrier</label>
              <input value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="ex: OUV001" required
                style={{ ...inp }} onFocus={e => (e.target.style.borderColor = '#3b82f6')} onBlur={e => (e.target.style.borderColor = '#1e2a3a')} />
              <p style={{ fontSize: 11, color: '#4a6080', margin: '6px 0 0' }}>Code unique d'identification sur la chaîne</p>
            </div>

            <div>
              <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 8, fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Qualification</label>
              <div style={{ display: 'flex', gap: 8 }}>
                {(['Q1', 'Q2', 'Q3'] as const).map(q => (
                  <button key={q} type="button" onClick={() => setQualification(q)} style={{
                    flex: 1, padding: '10px 0', borderRadius: 10, fontSize: 14, fontWeight: 700,
                    background: qualification === q ? '#1e40af' : '#131f2e',
                    border: `1px solid ${qualification === q ? '#3b82f6' : '#1e2a3a'}`,
                    color: qualification === q ? '#93c5fd' : '#64748b',
                    cursor: 'pointer', transition: 'all .15s',
                  }}>{q}</button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                {[
                  { q: 'Q1', label: 'Débutant' },
                  { q: 'Q2', label: 'Confirmé' },
                  { q: 'Q3', label: 'Expert' },
                ].map(({ q, label }) => (
                  <p key={q} style={{ flex: 1, textAlign: 'center', fontSize: 10, color: '#4a6080', margin: 0 }}>{label}</p>
                ))}
              </div>
            </div>

            <button type="submit" disabled={loading} style={{
              background: '#1d4ed8', border: 'none', borderRadius: 10, color: '#fff',
              fontSize: 14, fontWeight: 700, padding: '12px 0', cursor: 'pointer',
              opacity: loading ? .6 : 1, marginTop: 4, transition: 'opacity .15s',
            }}>
              {loading ? 'Enregistrement…' : 'Accéder au système'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
