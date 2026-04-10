import { useState, useRef, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { useConfig } from "./ConfigContext";
import ConfirmModal from "./components/ConfirmModal";
import AgentManager, { AgentConfig } from "./components/AgentManager";

interface Message {
  role: 'user' | 'assistant' | 'system' | 'thought' | 'success' | 'delegation' | 'worker_command' | 'worker_result' | 'worker_thought';
  content: string;
  agentName?: string;
  agentRole?: string;
}

function SettingsModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { apiKey, setApiKey, model, setModel, provider, setProvider, accessLevel, setAccessLevel, workspace, setWorkspace } = useConfig();

  if (!isOpen) return null;

  const handleProviderChange = (newProvider: 'google' | 'openai' | 'groq') => {
    setProvider(newProvider);
    if (newProvider === 'google') setModel('gemini-3-flash');
    else if (newProvider === 'groq') setModel('llama-3.3-70b-versatile');
    else setModel('gpt-4o-mini');
  };

  return (
    <div className="settings-modal-overlay">
      <div className="settings-modal">
        <h2>Settings</h2>
        <div className="form-group">
          <label>Provider</label>
          <select value={provider} onChange={e => handleProviderChange(e.target.value as 'google' | 'openai' | 'groq')}>
            <option value="google">Google Gemini</option>
            <option value="openai">OpenAI</option>
            <option value="groq">Groq</option>
          </select>
        </div>
        <div className="form-group">
          <label>{provider === 'google' ? 'Google' : provider === 'groq' ? 'Groq' : 'OpenAI'} API Key</label>
          <input
            type="password"
            value={apiKey}
            onChange={e => setApiKey(e.target.value)}
            placeholder={`Enter ${provider === 'google' ? 'Google' : provider === 'groq' ? 'Groq' : 'OpenAI'} API Key...`}
          />
        </div>
        <div className="form-group">
          <label>LLM Model</label>
          <select value={model} onChange={e => setModel(e.target.value)}>
            {provider === 'google' ? (
              <>
                <option value="gemini-2.5-flash">Gemini 2.5 Flash (Padrão)</option>
                <option value="gemini-2.5-pro">Gemini 2.5 Pro (Raciocínio)</option>
                <option value="gemini-3-flash-preview">Gemini 3 Flash Preview</option>
                <option value="gemini-3.1-flash-lite-preview">Gemini 3.1 Flash Lite Preview (JSON)</option>
                <option value="gemini-2.5-flash-lite">Gemini 2.5 Flash Lite</option>
                <option value="gemini-2.0-flash">Gemini 2.0 Flash</option>
                <option value="gemma-4-31b-it">Gemma 4 31B (Open)</option>
                <option value="gemma-4-26b-a4b-it">Gemma 4 26B (Open)</option>
              </>
            ) : provider === 'groq' ? (
              <>
                <option value="llama-3.1-8b-instant">LLaMA 3.1 8B Instant</option>
                <option value="llama-3.3-70b-versatile">LLaMA 3.3 70B Versatile</option>
                <option value="openai/gpt-oss-20b">OpenAI GPT OSS 20B</option>
                <option value="meta-llama/llama-4-scout-17b-16e-instruct">Llama 4 Scout 17B</option>
              </>
            ) : (
              <>
                <option value="gpt-4o-mini">GPT-4o Mini (Recomendado/Grátis)</option>
                <option value="gpt-4o">GPT-4o</option>
                <option value="gpt-3.5-turbo">GPT-3.5 Turbo (Legado)</option>
              </>
            )}
          </select>
        </div>
        <div className="form-group">
          <label>Access Level</label>
          <select
            value={accessLevel}
            onChange={e => setAccessLevel(e.target.value as 'Sandboxed' | 'Full')}
          >
            <option value="Sandboxed">Sandboxed (Safe)</option>
            <option value="Full">Full Desktop Access</option>
          </select>
        </div>
        <div className="form-group">
          <label>Workspace Path</label>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <input
              type="text"
              value={workspace}
              onChange={e => setWorkspace(e.target.value)}
              placeholder="e.g. /home/user/projects/my-app"
              style={{ flexGrow: 1 }}
            />
            <button 
              className="close-modal-btn" 
              style={{ margin: 0, padding: '0 1rem', width: 'auto' }}
              onClick={async () => {
                  const selected = await open({
                    directory: true,
                    multiple: false,
                    title: 'Selecionar Pasta do Projeto'
                  });
                  console.log("Selected workspace (settings):", selected);
                  if (selected) {
                    const path = Array.isArray(selected) ? selected[0] : selected;
                    setWorkspace(path as string);
                  }
              }}
            >
              Browse
            </button>
          </div>
        </div>
        <button className="close-modal-btn" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}

export default function App() {
  const { apiKey, model, provider, accessLevel, workspace, setWorkspace } = useConfig();
  const [isSettingsOpen, setSettingsOpen] = useState(false);
  const [isAgentManagerOpen, setAgentManagerOpen] = useState(false);
  const [multiAgents, setMultiAgents] = useState<AgentConfig[]>(() => {
    try { return JSON.parse(localStorage.getItem('multi_agents') || '[]'); } catch { return []; }
  });
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [pendingOutsideCmd, setPendingOutsideCmd] = useState<string | null>(null);
  const [pendingNextMessages, setPendingNextMessages] = useState<Message[]>([]);
  const [pendingIteration, setPendingIteration] = useState(0);
  const [pendingStartIndex, setPendingStartIndex] = useState(0);

  // removed pendingToolCall since we want automatic execution
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const organizer = multiAgents.find(a => a.role === 'Organizer');
  const workers = multiAgents.filter(a => a.role !== 'Organizer');
  const isMultiAgentMode = !!organizer;

  async function runMultiAgentMode(userMsg: string, msgs: Message[]) {
    try {
      const response = await fetch('http://localhost:3000/api/orchestrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ organizer, workers, userMessage: userMsg, workspace })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Orchestration failed');

      let nextMessages = [...msgs];
      for (const event of data.events) {
        if (event.type === 'done') {
          nextMessages.push({ role: 'success', content: '' });
          break;
        }
        if (event.type === 'error') {
          nextMessages.push({ role: 'system', content: event.content });
          break;
        }
        nextMessages.push({
          role: event.type as any,
          content: event.content,
          agentName: event.agent,
          agentRole: event.role
        });
      }
      setMessages(nextMessages);
    } catch (err: any) {
      setMessages(prev => [...prev, { role: 'system', content: `API Error: ${err.message}` }]);
    }
  }

  async function processLoop(msgs: Message[], iteration: number = 0, taskStartIndex: number = msgs.length - 1) {
    if (iteration > 20) {
      setMessages(prev => [...prev, { role: "system", content: "Agent stopped (max iterations reached)." }]);
      return;
    }
    try {
      const response = await fetch("http://localhost:3000/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey, model, provider, messages: msgs.filter(m => m.role !== 'success') }),
      });

      const responseData = await response.json();
      if (!response.ok) throw new Error(responseData.error || "Gateway request failed");

      let nextMessages = [...msgs];
      if (responseData.thought && responseData.thought.trim()) {
        nextMessages.push({ role: "thought", content: responseData.thought });
      }
      if (responseData.message && responseData.message.trim()) {
        nextMessages.push({ role: "assistant", content: responseData.message });
      }
      setMessages(nextMessages);

      const isDone = responseData.is_done !== false;

      if (responseData.tool_calls && responseData.tool_calls.length > 0) {
        const toolCall = responseData.tool_calls[0];
        const args = JSON.parse(toolCall.function.arguments);

        let sysResult = "";
        try {
          sysResult = await invoke("execute_system_command", {
            command: args.command,
            accessLevel: accessLevel,
            workspace: workspace,
            forceOutside: false
          });
          nextMessages = [...nextMessages, { role: "assistant" as const, content: `> ${args.command}\n${sysResult}` }];
        } catch (sysErr: any) {
          if (sysErr === "OUTSIDE_WORKSPACE_ATTEMPT") {
             setPendingOutsideCmd(args.command);
             setPendingNextMessages(nextMessages);
             setPendingIteration(iteration);
             setPendingStartIndex(taskStartIndex);
             setIsConfirmModalOpen(true);
             return;
          }
          nextMessages = [...nextMessages, { role: "system" as const, content: `OS Error: ${sysErr}` }];
        }

        setMessages(nextMessages);
      }

      if (!isDone) {
        processLoop(nextMessages, iteration + 1, taskStartIndex);
      } else {
        const priorHistory = msgs.slice(0, taskStartIndex);
        const userPrompt = msgs[taskStartIndex];
        const finalMessages: Message[] = [...priorHistory, userPrompt];
        if (responseData.message && responseData.message.trim()) {
          finalMessages.push({ role: "assistant", content: responseData.message });
        }
        finalMessages.push({ role: "success", content: "" });
        setMessages(finalMessages);
      }
    } catch (err: any) {
      const priorHistory = msgs.slice(0, taskStartIndex);
      const userPrompt = msgs[taskStartIndex];
      
      setMessages([
        ...priorHistory, 
        userPrompt, 
        { role: "system", content: `API Error: ${err.message}` }
      ]);
    }
  }

  const handleConfirmOutside = async () => {
    if (!pendingOutsideCmd) return;
    setIsConfirmModalOpen(false);
    let msgs = [...pendingNextMessages];
    try {
        const sysResult = await invoke<string>("execute_system_command", {
            command: pendingOutsideCmd,
            accessLevel: accessLevel,
            workspace: workspace,
            forceOutside: true
        });
        msgs = [...msgs, { role: "assistant" as const, content: `> ${pendingOutsideCmd}\n${sysResult}` }];
    } catch (sysErr: any) {
        msgs = [...msgs, { role: "system" as const, content: `OS Error: ${sysErr}` }];
    }
    setMessages(msgs);
    processLoop(msgs, pendingIteration + 1, pendingStartIndex);
  };

  const handleCancelOutside = () => {
    setIsConfirmModalOpen(false);
    let msgs = [...pendingNextMessages];
    msgs = [...msgs, { role: "system" as const, content: `OS Error: Ação Negada: Comando tentando acessar ou atuar fora do workspace atual.` }];
    setMessages(msgs);
    processLoop(msgs, pendingIteration + 1, pendingStartIndex);
  };

  async function handleSend() {
    if (!input.trim()) return;
    if (!isMultiAgentMode && !apiKey) {
      alert(`Please configure your API Key in Settings or create agents in the Agent Manager.`);
      setSettingsOpen(true);
      return;
    }
    const userMsg = input;
    const newMessages: Message[] = [...messages, { role: "user" as const, content: userMsg }];
    setMessages(newMessages);
    setInput("");

    if (isMultiAgentMode) {
      await runMultiAgentMode(userMsg, newMessages);
    } else {
      processLoop(newMessages);
    }
  }

  const handleSelectWorkspace = async () => {
    try {
      const selected = await open({ 
        directory: true, 
        multiple: false,
        title: 'Selecionar Pasta do Projeto'
      });
      console.log("Selected workspace (initial):", selected);
      if (selected) {
        // No Tauri v2, se multiple: false, retorna string ou null, 
        // mas tratamos array por precaução.
        const path = Array.isArray(selected) ? selected[0] : selected;
        console.log("Setting workspace to:", path);
        setWorkspace(path as string);
      }
    } catch (err) { 
      console.error("Erro ao abrir seletor:", err); 
    }
  };

  if (!workspace) {
    return (
      <div className="app-container" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <SettingsModal isOpen={isSettingsOpen} onClose={() => setSettingsOpen(false)} />
        <svg
          className="settings-icon"
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          onClick={() => setSettingsOpen(true)}
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>

        <div style={{ textAlign: "center", maxWidth: "400px" }}>
           <h1 style={{ marginBottom: '1rem', color: 'var(--text-primary)' }}>OS Agent</h1>
           <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>Nenhum Workspace selecionado. Você precisa abrir uma pasta para o agente operar.</p>
           <button 
              className="send-btn" 
              style={{ padding: '0.8rem 2rem', fontSize: '1rem' }} 
              onClick={handleSelectWorkspace}>
              Abrir Pasta...
           </button>
        </div>
      </div>
    );
  }

  return (
    <div className="app-container">
      <div style={{ position: 'absolute', top: '1rem', right: '1rem', display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
        {isMultiAgentMode && (
          <span style={{ fontSize: '0.72rem', color: '#6366f1', background: 'rgba(99,102,241,0.12)', padding: '0.2rem 0.6rem', borderRadius: '20px', fontWeight: 600 }}>
            Multi-Agent
          </span>
        )}
        <svg
          width="22" height="22" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
          style={{ cursor: 'pointer', opacity: 0.7 }}
          onClick={() => setAgentManagerOpen(true)}
        >
          <circle cx="9" cy="7" r="4"/><path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/>
          <circle cx="19" cy="7" r="2"/><path d="M23 21v-1a3 3 0 0 0-2-2.83"/>
        </svg>
        <svg
        className="settings-icon"
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ position: 'static' }}
        onClick={() => setSettingsOpen(true)}
      >
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
      </div>

      <AgentManager
        isOpen={isAgentManagerOpen}
        onClose={() => {
          setAgentManagerOpen(false);
          try { setMultiAgents(JSON.parse(localStorage.getItem('multi_agents') || '[]')); } catch {}
        }}
      />

      <ConfirmModal 
        isOpen={isConfirmModalOpen} 
        command={pendingOutsideCmd} 
        message="O agente solicitou executar um comando que pode afetar diretórios fora do Workspace configurado. Permitir?"
        onConfirm={handleConfirmOutside} 
        onCancel={handleCancelOutside} 
      />

      <SettingsModal isOpen={isSettingsOpen} onClose={() => setSettingsOpen(false)} />

      <div className="chat-container">
        {messages.length === 0 && (
          <div style={{ margin: "auto", color: "var(--text-secondary)", textAlign: "center" }}>
            <h2 style={{ marginBottom: "1rem", color: "var(--text-primary)" }}>Antigravity OS Agent</h2>
            <p>Ready to assist. Configure your API key to begin.</p>
          </div>
        )}
        {messages.map((m, i) => {
          if (m.role === 'assistant' && m.content.startsWith('> ')) {
            const lines = m.content.split('\n');
            const cmd = lines[0].substring(2);
            return (
              <div key={i} className="message" style={{ background: 'transparent', padding: '0.2rem 1rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>• running </span>
                <code style={{ background: 'var(--bg-dark)', padding: '0.2rem 0.4rem', borderRadius: '4px', fontSize: '0.9em' }}>{cmd}</code>
              </div>
            );
          }
          if (m.role === 'thought' || m.role === 'organizer_thought' as any || m.role === 'worker_thought' as any) {
            return (
              <div key={i} className="message" style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', opacity: 0.5, fontStyle: 'italic', padding: '0.2rem 1rem', fontSize: '0.85rem' }}>
                {m.agentName && <span style={{ fontWeight: 600, fontStyle: 'normal', marginRight: '0.4rem' }}>[{m.agentName}]</span>}
                {m.content}
              </div>
            );
          }
          if (m.role === 'delegation' as any) {
            return (
              <div key={i} style={{ padding: '0.25rem 1rem', fontSize: '0.8rem', color: '#6366f1', opacity: 0.8 }}>
                ⟳ {m.agentName} → delegating to <strong>{m.agentRole && m.content.match(/to (\S+)/)?.[1]}</strong>...
              </div>
            );
          }
          if (m.role === 'worker_command' as any) {
            return (
              <div key={i} style={{ padding: '0.2rem 1rem', background: 'transparent' }}>
                <span style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>• </span>
                <code style={{ background: 'var(--bg-dark)', padding: '0.15rem 0.4rem', borderRadius: '4px', fontSize: '0.85em', color: '#f59e0b' }}>{m.content}</code>
              </div>
            );
          }
          if (m.role === 'worker_result' as any) {
            return (
              <div key={i} style={{ padding: '0.2rem 1rem', background: 'transparent' }}>
                <code style={{ background: 'var(--bg-dark)', padding: '0.15rem 0.4rem', borderRadius: '4px', fontSize: '0.82em', color: 'var(--text-secondary)', display: 'block', whiteSpace: 'pre-wrap', maxHeight: '200px', overflowY: 'auto' }}>{m.content}</code>
              </div>
            );
          }
          if (m.role === 'success') {
            return (
              <div key={i} className={`message ${m.role}`} style={{ 
                background: 'transparent', 
                color: 'var(--text-secondary)', 
                padding: '0.2rem 1rem',
                fontSize: '0.8rem',
                opacity: 0.6,
                marginTop: '-0.5rem'
              }}>
                Task finished
              </div>
            );
          }
          return (
            <div key={i} className={`message ${m.role}`}>
              {m.role === "system" ? <strong>⚠️ {m.content}</strong> : m.content}
            </div>
          );
        })}
        <div ref={chatEndRef} />
      </div>

      <div className="input-area">
        <input
          className="input-field"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === "Enter" && handleSend()}
          placeholder="Ask the agent to perform a system task..."
        />
        <button className="send-btn" onClick={handleSend}>Send</button>
      </div>
    </div>
  );
}
