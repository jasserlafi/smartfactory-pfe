import React, { useState } from 'react';
import { auth, googleProvider } from '../firebase';
import { signInWithPopup, createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { Settings, Mail, Lock, User, AlertCircle } from 'lucide-react';

const inp: React.CSSProperties = {
  width: '100%', background: '#0f1623', border: '1px solid #1e2a3a',
  borderRadius: 10, padding: '11px 14px', color: '#e2e8f0', fontSize: 14,
  outline: 'none', transition: 'border-color .15s',
};

export const Auth: React.FC = () => {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  const [name,     setName]     = useState('');
  const [error,    setError]    = useState<string | null>(null);
  const [loading,  setLoading]  = useState(false);

  const handleGoogle = async () => {
    try { setLoading(true); setError(null); await signInWithPopup(auth, googleProvider); }
    catch (e: any) { setError(e.message ?? 'Erreur Google'); }
    finally { setLoading(false); }
  };

  const handleEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true); setError(null);
      if (isSignUp) {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        if (name) await updateProfile(cred.user, { displayName: name });
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (err: any) { setError(err.message ?? 'Erreur de connexion'); }
    finally { setLoading(false); }
  };

  return (
    <div style={{ minHeight: '100vh', background: '#0a1120', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, fontFamily: "'Inter', system-ui, sans-serif" }}>
      {/* Background grid pattern */}
      <div style={{ position: 'fixed', inset: 0, backgroundImage: 'radial-gradient(#1e2a3a 1px, transparent 1px)', backgroundSize: '32px 32px', opacity: 0.4, pointerEvents: 'none' }} />

      <div style={{ width: '100%', maxWidth: 420, position: 'relative' }}>
        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: 36 }}>
          <div style={{ display: 'inline-flex', background: '#1e40af', borderRadius: 16, padding: '12px 16px', marginBottom: 16 }}>
            <Settings size={28} color="#93c5fd" />
          </div>
          <h1 style={{ fontSize: 26, fontWeight: 800, color: '#e2e8f0', margin: 0 }}>
            SMART<span style={{ color: '#3b82f6' }}>FACTORY</span>
          </h1>
          <p style={{ fontSize: 12, color: '#64748b', margin: '6px 0 0', letterSpacing: '0.08em' }}>Système de Gestion Industrielle · YUCCAINFO</p>
        </div>

        {/* Card */}
        <div style={{ background: '#0f1623', border: '1px solid #1e2a3a', borderRadius: 20, padding: 32, boxShadow: '0 24px 64px rgba(0,0,0,.5)' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#e2e8f0', margin: '0 0 6px' }}>
            {isSignUp ? 'Créer un compte' : 'Connexion'}
          </h2>
          <p style={{ fontSize: 13, color: '#64748b', margin: '0 0 24px' }}>
            {isSignUp ? 'Rejoignez la plateforme SmartFactory' : 'Accédez à votre tableau de bord'}
          </p>

          {error && (
            <div style={{ display: 'flex', gap: 10, background: '#2d0a0a', border: '1px solid #991b1b', borderRadius: 10, padding: '12px 14px', marginBottom: 20 }}>
              <AlertCircle size={16} color="#ef4444" style={{ flexShrink: 0, marginTop: 1 }} />
              <p style={{ fontSize: 13, color: '#fca5a5', margin: 0 }}>{error}</p>
            </div>
          )}

          <form onSubmit={handleEmail} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {isSignUp && (
              <div>
                <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 6, fontWeight: 500 }}>Nom complet</label>
                <div style={{ position: 'relative' }}>
                  <User size={15} color="#4a6080" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
                  <input value={name} onChange={e => setName(e.target.value)} placeholder="Jean Dupont" required={isSignUp}
                    style={{ ...inp, paddingLeft: 36 }} onFocus={e => (e.target.style.borderColor = '#3b82f6')} onBlur={e => (e.target.style.borderColor = '#1e2a3a')} />
                </div>
              </div>
            )}

            <div>
              <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 6, fontWeight: 500 }}>Email</label>
              <div style={{ position: 'relative' }}>
                <Mail size={15} color="#4a6080" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="nom@entreprise.com" required
                  style={{ ...inp, paddingLeft: 36 }} onFocus={e => (e.target.style.borderColor = '#3b82f6')} onBlur={e => (e.target.style.borderColor = '#1e2a3a')} />
              </div>
            </div>

            <div>
              <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 6, fontWeight: 500 }}>Mot de passe</label>
              <div style={{ position: 'relative' }}>
                <Lock size={15} color="#4a6080" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" required
                  style={{ ...inp, paddingLeft: 36 }} onFocus={e => (e.target.style.borderColor = '#3b82f6')} onBlur={e => (e.target.style.borderColor = '#1e2a3a')} />
              </div>
            </div>

            <button type="submit" disabled={loading} style={{
              width: '100%', background: '#1d4ed8', border: 'none', borderRadius: 10,
              color: '#fff', fontSize: 14, fontWeight: 700, padding: '12px 0', cursor: 'pointer',
              opacity: loading ? .6 : 1, marginTop: 4, transition: 'opacity .15s',
            }}>
              {loading ? 'Chargement…' : isSignUp ? 'Créer le compte' : 'Se connecter'}
            </button>
          </form>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '20px 0' }}>
            <div style={{ flex: 1, height: 1, background: '#1e2a3a' }} />
            <span style={{ fontSize: 12, color: '#4a6080' }}>ou</span>
            <div style={{ flex: 1, height: 1, background: '#1e2a3a' }} />
          </div>

          <button onClick={handleGoogle} disabled={loading} style={{
            width: '100%', background: '#131f2e', border: '1px solid #1e2a3a', borderRadius: 10,
            color: '#e2e8f0', fontSize: 13, fontWeight: 600, padding: '11px 0',
            cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
          }}>
            <svg width="18" height="18" viewBox="0 0 18 18"><path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill="#4285F4"/><path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z" fill="#34A853"/><path d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" fill="#FBBC05"/><path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" fill="#EA4335"/></svg>
            Continuer avec Google
          </button>

          <p style={{ textAlign: 'center', fontSize: 13, color: '#64748b', margin: '20px 0 0' }}>
            {isSignUp ? 'Déjà un compte ?' : 'Pas de compte ?'}{' '}
            <button onClick={() => { setIsSignUp(!isSignUp); setError(null); }} style={{ background: 'none', border: 'none', color: '#3b82f6', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>
              {isSignUp ? 'Se connecter' : 'Créer un compte'}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};
