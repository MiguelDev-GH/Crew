import { createContext, useContext, useState, useEffect, ReactNode } from 'react';

interface ConfigState {
  apiKey: string;
  model: string;
  provider: 'google' | 'openai' | 'groq';
  accessLevel: 'Sandboxed' | 'Full';
  workspace: string;
  setApiKey: (key: string) => void;
  setModel: (model: string) => void;
  setProvider: (provider: 'google' | 'openai' | 'groq') => void;
  setAccessLevel: (level: 'Sandboxed' | 'Full') => void;
  setWorkspace: (ws: string) => void;
}

const ConfigContext = createContext<ConfigState | undefined>(undefined);

export function ConfigProvider({ children }: { children: ReactNode }) {
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('agent_api_key') || '');
  const [model, setModel] = useState(() => localStorage.getItem('agent_model') || 'gemini-2.5-flash');
  const [provider, setProvider] = useState<'google' | 'openai' | 'groq'>(
    () => (localStorage.getItem('agent_provider') as any) || 'google'
  );
  const [accessLevel, setAccessLevel] = useState<'Sandboxed' | 'Full'>(
    () => (localStorage.getItem('agent_access_level') as any) || 'Sandboxed'
  );
  const [workspace, setWorkspace] = useState(() => localStorage.getItem('agent_workspace') || '');

  // Efeito para salvar sempre que algo mudar
  useEffect(() => {
    localStorage.setItem('agent_api_key', apiKey);
    localStorage.setItem('agent_model', model);
    localStorage.setItem('agent_provider', provider);
    localStorage.setItem('agent_access_level', accessLevel);
    localStorage.setItem('agent_workspace', workspace);
  }, [apiKey, model, provider, accessLevel, workspace]);

  return (
    <ConfigContext.Provider value={{ 
      apiKey, model, provider, accessLevel, workspace, 
      setApiKey, setModel, setProvider, setAccessLevel, setWorkspace 
    }}>
      {children}
    </ConfigContext.Provider>
  );
}

export function useConfig() {
  const context = useContext(ConfigContext);
  if (!context) {
    throw new Error('useConfig must be used within a ConfigProvider');
  }
  return context;
}
