import { useState, useEffect } from 'react';

export interface AgentConfig {
  id: string;
  name: string;
  role: 'Organizer' | 'Developer' | 'Researcher' | 'Command Executor';
  apiKey: string;
  model: string;
  provider: 'google' | 'openai' | 'groq';
}

const EMPTY_FORM: Omit<AgentConfig, 'id'> = {
  name: '',
  role: 'Command Executor',
  apiKey: '',
  model: 'gemini-2.5-flash',
  provider: 'google'
};

const ROLE_DESCRIPTIONS: Record<string, string> = {
  'Organizer': 'Receives user prompts, plans tasks, and delegates to workers. The main brain.',
  'Developer': 'Writes and refactors code based on instructions from the Organizer.',
  'Researcher': 'Analyzes files, docs, or data and reports findings to the Organizer.',
  'Command Executor': 'Runs terminal commands in a ReAct loop until the sub-task is done.'
};

const MODEL_OPTIONS: Record<string, { value: string; label: string }[]> = {
  google: [
    { value: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Padrão)' },
    { value: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Raciocínio)' },
    { value: 'gemini-3-flash-preview', label: 'Gemini 3 Flash Preview' },
    { value: 'gemini-3.1-flash-lite-preview', label: 'Gemini 3.1 Flash Lite Preview (JSON)' },
    { value: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash Lite' },
    { value: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
    { value: 'gemma-4-31b-it', label: 'Gemma 4 31B (Open)' },
    { value: 'gemma-4-26b-a4b-it', label: 'Gemma 4 26B (Open)' },
  ],
  openai: [
    { value: 'gpt-4o-mini', label: 'GPT-4o Mini (Recomendado/Grátis)' },
    { value: 'gpt-4o', label: 'GPT-4o' },
    { value: 'gpt-3.5-turbo', label: 'GPT-3.5 Turbo (Legado)' },
  ],
  groq: [
    { value: 'llama-3.1-8b-instant', label: 'LLaMA 3.1 8B Instant' },
    { value: 'llama-3.3-70b-versatile', label: 'LLaMA 3.3 70B Versatile' },
    { value: 'openai/gpt-oss-20b', label: 'OpenAI GPT OSS 20B' },
    { value: 'meta-llama/llama-4-scout-17b-16e-instruct', label: 'Llama 4 Scout 17B' },
  ],
};

const DEFAULT_MODELS: Record<string, string> = {
  google: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  groq: 'llama-3.3-70b-versatile',
};

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export default function AgentManager({ isOpen, onClose }: Props) {
  const [agents, setAgents] = useState<AgentConfig[]>([]);
  const [form, setForm] = useState<Omit<AgentConfig, 'id'>>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem('multi_agents');
    if (stored) {
      const parsed: AgentConfig[] = JSON.parse(stored);
      setAgents(parsed);
      syncToBackend(parsed);
    }
  }, []);

  const saveAgents = (updated: AgentConfig[]) => {
    setAgents(updated);
    localStorage.setItem('multi_agents', JSON.stringify(updated));
    syncToBackend(updated);
  };

  const syncToBackend = async (agentList: AgentConfig[]) => {
    try {
      for (const agent of agentList) {
        await fetch('http://localhost:3000/api/agents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(agent)
        });
      }
    } catch {}
  };

  const handleSubmit = async () => {
    if (!form.name || !form.apiKey || !form.model) return;

    const agent: AgentConfig = { ...form, id: editingId || `agent_${Date.now()}` };

    let updated: AgentConfig[];
    if (editingId) {
      updated = agents.map(a => a.id === editingId ? agent : a);
      try {
        await fetch(`http://localhost:3000/api/agents/${editingId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(agent)
        });
      } catch {}
    } else {
      updated = [...agents, agent];
      try {
        await fetch('http://localhost:3000/api/agents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(agent)
        });
      } catch {}
    }

    saveAgents(updated);
    setForm(EMPTY_FORM);
    setEditingId(null);
    setShowForm(false);
  };

  const handleEdit = (agent: AgentConfig) => {
    setForm({ name: agent.name, role: agent.role, apiKey: agent.apiKey, model: agent.model, provider: agent.provider });
    setEditingId(agent.id);
    setShowForm(true);
  };

  const handleDelete = async (id: string) => {
    try {
      await fetch(`http://localhost:3000/api/agents/${id}`, { method: 'DELETE' });
    } catch {}
    saveAgents(agents.filter(a => a.id !== id));
  };

  const handleCancel = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setShowForm(false);
  };

  const ROLE_COLORS: Record<string, string> = {
    'Organizer': '#6366f1',
    'Developer': '#10b981',
    'Researcher': '#f59e0b',
    'Command Executor': '#ef4444'
  };

  if (!isOpen) return null;

  return (
    <div className="settings-modal-overlay">
      <div className="settings-modal" style={{ maxWidth: '600px', width: '90vw' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
          <h2 style={{ margin: 0 }}>Agent Team</h2>
          <button className="close-modal-btn" style={{ margin: 0, padding: '0.4rem 1rem', width: 'auto' }} onClick={onClose}>Done</button>
        </div>

        {agents.length === 0 && !showForm && (
          <div style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: '2rem 0', marginBottom: '1rem' }}>
            <p style={{ marginBottom: '0.5rem', fontSize: '2rem' }}>🤖</p>
            <p>No agents configured yet.</p>
            <p style={{ fontSize: '0.85rem', opacity: 0.7 }}>Create an <strong>Organizer</strong> to enable multi-agent mode.</p>
          </div>
        )}

        {agents.length > 0 && (
          <div style={{ marginBottom: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {agents.map(agent => (
              <div key={agent.id} style={{
                background: 'var(--bg-dark)',
                borderRadius: '10px',
                padding: '0.9rem 1.1rem',
                display: 'flex',
                alignItems: 'center',
                gap: '1rem',
                border: '1px solid var(--border)'
              }}>
                <div style={{
                  width: '10px', height: '10px', borderRadius: '50%',
                  background: ROLE_COLORS[agent.role] || '#888',
                  flexShrink: 0
                }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>{agent.name}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', gap: '0.75rem', marginTop: '0.2rem' }}>
                    <span style={{ color: ROLE_COLORS[agent.role], fontWeight: 500 }}>{agent.role}</span>
                    <span>{agent.model}</span>
                    <span style={{ textTransform: 'capitalize' }}>{agent.provider}</span>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexShrink: 0 }}>
                  <button onClick={() => handleEdit(agent)} style={{
                    background: 'transparent', border: '1px solid var(--border)',
                    borderRadius: '6px', padding: '0.3rem 0.7rem',
                    color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '0.8rem'
                  }}>Edit</button>
                  <button onClick={() => handleDelete(agent.id)} style={{
                    background: 'transparent', border: '1px solid rgba(239,68,68,0.4)',
                    borderRadius: '6px', padding: '0.3rem 0.7rem',
                    color: '#ef4444', cursor: 'pointer', fontSize: '0.8rem'
                  }}>Remove</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {showForm ? (
          <div style={{ background: 'var(--bg-dark)', borderRadius: '12px', padding: '1.2rem', border: '1px solid var(--border)' }}>
            <h3 style={{ margin: '0 0 1rem 0', fontSize: '1rem' }}>{editingId ? 'Edit Agent' : 'New Agent'}</h3>

            <div className="form-group">
              <label>Name</label>
              <input type="text" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Main Organizer, Backend Dev..." />
            </div>

            <div className="form-group">
              <label>Role</label>
              <select value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value as any }))}>
                <option value="Organizer">Organizer</option>
                <option value="Developer">Developer</option>
                <option value="Researcher">Researcher</option>
                <option value="Command Executor">Command Executor</option>
              </select>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.3rem', display: 'block' }}>
                {ROLE_DESCRIPTIONS[form.role]}
              </span>
            </div>

            <div className="form-group">
              <label>Provider</label>
              <select value={form.provider} onChange={e => {
                const p = e.target.value as 'google' | 'openai' | 'groq';
                setForm(f => ({ ...f, provider: p, model: DEFAULT_MODELS[p] }));
              }}>
                <option value="google">Google Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="groq">Groq</option>
              </select>
            </div>

            <div className="form-group">
              <label>Model</label>
              <select value={form.model} onChange={e => setForm(f => ({ ...f, model: e.target.value }))}>
                {(MODEL_OPTIONS[form.provider] || []).map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label>API Key</label>
              <input type="password" value={form.apiKey} onChange={e => setForm(f => ({ ...f, apiKey: e.target.value }))} placeholder="Paste your API key..." />
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem' }}>
              <button className="send-btn" style={{ flex: 1 }} onClick={handleSubmit}>{editingId ? 'Save Changes' : 'Add Agent'}</button>
              <button className="close-modal-btn" style={{ width: 'auto', padding: '0 1rem', margin: 0 }} onClick={handleCancel}>Cancel</button>
            </div>
          </div>
        ) : (
          <button className="send-btn" style={{ width: '100%' }} onClick={() => setShowForm(true)}>
            + Create Agent
          </button>
        )}
      </div>
    </div>
  );
}
