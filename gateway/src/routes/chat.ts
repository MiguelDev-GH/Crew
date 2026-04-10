import { Router } from 'express';
import { proxyChat } from '../services/llm.service';
import { AgentConfig } from '../services/llm.service';
import { runOrchestration, OrchestratorEvent } from '../services/orchestrator.service';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);
const router = Router();

router.post('/chat', async (req, res) => {
  const { apiKey, model, messages, provider } = req.body;

  if (!apiKey || !model || !messages) {
    return res.status(400).json({ error: 'Missing apiKey, model or messages in request body.' });
  }

  try {
    const result = await proxyChat(apiKey, model, messages, provider);
    res.json(result);
  } catch (error: any) {
    console.error('Chat error:', error);
    res.status(500).json({ error: error.message || 'Internal Server Error' });
  }
});

router.post('/orchestrate', async (req, res) => {
  const { organizer, workers, userMessage, workspace } = req.body;

  if (!organizer || !userMessage) {
    return res.status(400).json({ error: 'Missing organizer or userMessage.' });
  }

  const events: OrchestratorEvent[] = [];

  const executeCommand = async (command: string): Promise<string> => {
    try {
      const options: any = { timeout: 30000, encoding: 'utf8' };
      if (workspace) options.cwd = workspace;
      const result = await execAsync(command, options) as unknown as { stdout: string; stderr: string };
      return result.stdout || result.stderr || '(no output)';
    } catch (err: any) {
      return String(err.stderr || err.message || 'Command failed');
    }
  };

  try {
    await runOrchestration(
      organizer as AgentConfig,
      (workers || []) as AgentConfig[],
      userMessage,
      workspace || '',
      (event: OrchestratorEvent) => {
        events.push(event);
      },
      executeCommand
    );
    res.json({ events });
  } catch (error: any) {
    console.error('Orchestration error:', error);
    res.status(500).json({ error: error.message || 'Orchestration failed' });
  }
});

export default router;
