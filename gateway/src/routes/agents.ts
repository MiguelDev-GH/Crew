import { Router } from 'express';
import { AgentConfig } from '../services/llm.service';

const router = Router();

const agentStore = new Map<string, AgentConfig>();

router.get('/', (req, res) => {
  res.json(Array.from(agentStore.values()));
});

router.post('/', (req, res) => {
  const { id, name, role, apiKey, model, provider } = req.body;
  if (!name || !role || !apiKey || !model || !provider) {
    return res.status(400).json({ error: 'Missing required fields: name, role, apiKey, model, provider.' });
  }
  const agentId = id || `agent_${Date.now()}`;
  const agent: AgentConfig = { id: agentId, name, role, apiKey, model, provider };
  agentStore.set(agentId, agent);
  res.status(201).json(agent);
});

router.put('/:id', (req, res) => {
  const { id } = req.params;
  if (!agentStore.has(id)) {
    return res.status(404).json({ error: 'Agent not found.' });
  }
  const existing = agentStore.get(id)!;
  const updated = { ...existing, ...req.body, id };
  agentStore.set(id, updated);
  res.json(updated);
});

router.delete('/:id', (req, res) => {
  const { id } = req.params;
  if (!agentStore.has(id)) {
    return res.status(404).json({ error: 'Agent not found.' });
  }
  agentStore.delete(id);
  res.status(204).send();
});

export default router;
