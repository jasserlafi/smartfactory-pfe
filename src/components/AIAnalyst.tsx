import React, { useState, useRef, useEffect } from 'react';
import { auth } from '../firebase';
import { Bot, Send, RefreshCw, X, TrendingUp, BarChart2, PieChart as PieIcon } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, PieChart, Pie, Cell } from 'recharts';

interface Message {
  role: 'user' | 'model';
  text: string;
  chart?: { type: 'chart'; chartType: 'bar' | 'line' | 'pie'; title: string; data: any[] };
}

interface AIAnalystProps {
  onClose?:        () => void;
  factoryContext?: { machines: any[]; alerts: any[]; workers: any[] };
}

const COLORS = ['#3b82f6', '#22c55e', '#ef4444', '#f59e0b', '#8b5cf6'];

export const AIAnalyst: React.FC<AIAnalystProps> = ({ onClose, factoryContext }) => {
  const [input,    setInput]    = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState<string | null>(null);
  const scrollRef  = useRef<HTMLDivElement>(null);
  const inputRef   = useRef<HTMLInputElement>(null);

  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [messages]);

  const parseMessage = (raw: string): Message => {
    const m = raw.match(/```json\n([\s\S]*?)\n```/);
    if (m) {
      try {
        const parsed = JSON.parse(m[1]);
        if (parsed.type === 'chart') return { role: 'model', text: raw.replace(/```json\n[\s\S]*?\n```/, '').trim(), chart: parsed };
      } catch {}
    }
    return { role: 'model', text: raw.trim() };
  };

  const handleSend = async () => {
    if (!input.trim() || loading) return;
    const userMsg: Message = { role: 'user', text: input };
    setMessages(p => [...p, userMsg]);
    setInput('');
    setLoading(true);
    setError(null);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Non authentifié');
      const token = await user.getIdToken();
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ prompt: input, history: messages.map(m => ({ role: m.role, parts: [{ text: m.text }] })), context: factoryContext }),
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error ?? 'Erreur IA'); }
      const data = await res.json();
      setMessages(p => [...p, parseMessage(data.text)]);
    } catch (err: any) { setError(err.message); }
    finally { setLoading(false); inputRef.current?.focus(); }
  };

  const renderChart = (chart: NonNullable<Message['chart']>) => (
    <div style={{ marginTop: 12, background: '#0f1623', border: '1px solid #1e2a3a', borderRadius: 10, padding: 14 }}>
      <p style={{ fontSize: 10, color: '#64748b', textTransform: 'uppercase', letterSpacing: '.1em', margin: '0 0 10px', display: 'flex', alignItems: 'center', gap: 6 }}>
        {chart.chartType === 'bar'  && <BarChart2 size={11} />}
        {chart.chartType === 'line' && <TrendingUp size={11} />}
        {chart.chartType === 'pie'  && <PieIcon size={11} />}
        {chart.title}
      </p>
      <div style={{ height: 160 }}>
        <ResponsiveContainer width="100%" height="100%">
          {chart.chartType === 'bar' ? (
            <BarChart data={chart.data}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#1e2a3a" />
              <XAxis dataKey="name" tick={{ fontSize: 9, fill: '#4a6080' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 9, fill: '#4a6080' }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ background: '#131f2e', border: '1px solid #1e2a3a', borderRadius: 8, fontSize: 11, color: '#e2e8f0' }} />
              <Bar dataKey="value" fill="#3b82f6" radius={[4, 4, 0, 0]} />
            </BarChart>
          ) : chart.chartType === 'line' ? (
            <LineChart data={chart.data}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#1e2a3a" />
              <XAxis dataKey="name" tick={{ fontSize: 9, fill: '#4a6080' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 9, fill: '#4a6080' }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ background: '#131f2e', border: '1px solid #1e2a3a', borderRadius: 8, fontSize: 11, color: '#e2e8f0' }} />
              <Line type="monotone" dataKey="value" stroke="#3b82f6" strokeWidth={2} dot={{ r: 3, fill: '#3b82f6', strokeWidth: 0 }} />
            </LineChart>
          ) : (
            <PieChart>
              <Pie data={chart.data} innerRadius={35} outerRadius={60} paddingAngle={4} dataKey="value">
                {chart.data.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
              </Pie>
              <Tooltip contentStyle={{ background: '#131f2e', border: '1px solid #1e2a3a', borderRadius: 8, fontSize: 11, color: '#e2e8f0' }} />
            </PieChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );

  const SUGGESTIONS = ['État de toutes les machines', 'Quelles alertes critiques ?', 'Opérateurs actifs', 'Analyse de performance'];

  return (
    <div style={{
      width: 360, flexShrink: 0, background: '#0f1623',
      borderLeft: '1px solid #1e2a3a', display: 'flex', flexDirection: 'column',
      height: '100%', fontFamily: "'Inter', system-ui, sans-serif",
    }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: '1px solid #1e2a3a', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ background: '#1e40af', borderRadius: 8, padding: '6px 7px' }}><Bot size={15} color="#93c5fd" /></div>
          <div>
            <p style={{ fontSize: 13, fontWeight: 700, color: '#e2e8f0', margin: 0 }}>AI Analyst</p>
            <p style={{ fontSize: 10, color: '#22c55e', margin: 0, display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#22c55e', display: 'inline-block' }} />
              Ollama · Prêt
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          <button onClick={() => setMessages([])} style={{ background: 'none', border: 'none', color: '#4a6080', cursor: 'pointer', padding: 6, borderRadius: 6 }} title="Réinitialiser"><RefreshCw size={15} /></button>
          {onClose && <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#4a6080', cursor: 'pointer', padding: 6, borderRadius: 6 }} title="Fermer"><X size={15} /></button>}
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {messages.length === 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 16, textAlign: 'center', padding: '0 24px' }}>
            <Bot size={36} color="#1e2a3a" />
            <div>
              <p style={{ fontSize: 13, fontWeight: 600, color: '#64748b', margin: '0 0 6px' }}>Analysez votre usine</p>
              <p style={{ fontSize: 12, color: '#4a6080', margin: 0, lineHeight: 1.6 }}>Posez des questions sur les machines, alertes, et performances en temps réel.</p>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
              {SUGGESTIONS.map(s => (
                <button key={s} onClick={() => { setInput(s); inputRef.current?.focus(); }} style={{
                  background: '#131f2e', border: '1px solid #1e2a3a', borderRadius: 8,
                  padding: '9px 12px', color: '#94a3b8', fontSize: 12, cursor: 'pointer',
                  textAlign: 'left', transition: 'border-color .15s',
                }}>{s}</button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={i} style={{ display: 'flex', flexDirection: msg.role === 'user' ? 'row-reverse' : 'row', gap: 8, alignItems: 'flex-start' }}>
            <div style={{
              width: 28, height: 28, borderRadius: 8, flexShrink: 0,
              background: msg.role === 'user' ? '#1e40af' : '#131f2e',
              border: '1px solid ' + (msg.role === 'user' ? '#1d4ed8' : '#1e2a3a'),
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              {msg.role === 'user' ? <span style={{ fontSize: 11, fontWeight: 700, color: '#93c5fd' }}>V</span> : <Bot size={13} color="#4a6080" />}
            </div>
            <div style={{ maxWidth: '80%' }}>
              <div style={{
                background: msg.role === 'user' ? '#1e3a5f' : '#131f2e',
                border: `1px solid ${msg.role === 'user' ? '#1d4ed8' : '#1e2a3a'}`,
                borderRadius: msg.role === 'user' ? '14px 4px 14px 14px' : '4px 14px 14px 14px',
                padding: '10px 14px',
              }}>
                {msg.text && <p style={{ fontSize: 13, color: '#cbd5e1', margin: 0, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{msg.text}</p>}
                {msg.chart && renderChart(msg.chart)}
              </div>
            </div>
          </div>
        ))}

        {loading && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <div style={{ width: 28, height: 28, borderRadius: 8, background: '#131f2e', border: '1px solid #1e2a3a', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Bot size={13} color="#4a6080" />
            </div>
            <div style={{ background: '#131f2e', border: '1px solid #1e2a3a', borderRadius: '4px 14px 14px 14px', padding: '12px 16px', display: 'flex', gap: 5, alignItems: 'center' }}>
              {[0, 0.2, 0.4].map(d => <div key={d} style={{ width: 6, height: 6, borderRadius: '50%', background: '#3b82f6', animation: `pulse-dot 1.2s ${d}s ease-in-out infinite` }} />)}
            </div>
          </div>
        )}

        {error && (
          <div style={{ background: '#2d0a0a', border: '1px solid #991b1b', borderRadius: 10, padding: '10px 14px', fontSize: 12, color: '#fca5a5' }}>
            ⚠ {error}
          </div>
        )}
      </div>

      {/* Input */}
      <div style={{ padding: '12px 16px', borderTop: '1px solid #1e2a3a', flexShrink: 0 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSend()}
            placeholder="Posez une question…"
            style={{
              flex: 1, background: '#131f2e', border: '1px solid #1e2a3a', borderRadius: 10,
              padding: '10px 14px', color: '#e2e8f0', fontSize: 13, outline: 'none',
              transition: 'border-color .15s',
            }}
            onFocus={e => (e.target.style.borderColor = '#3b82f6')}
            onBlur={e => (e.target.style.borderColor = '#1e2a3a')}
          />
          <button onClick={handleSend} disabled={loading || !input.trim()} style={{
            background: '#1d4ed8', border: 'none', borderRadius: 10, padding: '10px 12px',
            color: '#fff', cursor: 'pointer', opacity: loading || !input.trim() ? .4 : 1, transition: 'opacity .15s',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Send size={16} />
          </button>
        </div>
        <p style={{ fontSize: 10, color: '#4a6080', margin: '8px 0 0', textAlign: 'center' }}>Alimenté par Ollama · Données usine en temps réel</p>
      </div>
    </div>
  );
};
