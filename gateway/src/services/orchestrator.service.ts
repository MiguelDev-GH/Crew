import { AgentConfig, Message, callAgent } from './llm.service';

export interface OrchestratorEvent {
  type: 'organizer_thought' | 'organizer_message' | 'delegation' | 'worker_thought' | 'worker_command' | 'worker_result' | 'done' | 'error';
  agent?: string;
  role?: string;
  content: string;
}

const MAX_DELEGATIONS = 10;

export async function runOrchestration(
  organizer: AgentConfig,
  workers: AgentConfig[],
  userMessage: string,
  workspace: string,
  onEvent: (event: OrchestratorEvent) => void,
  executeCommand: (command: string) => Promise<string>
): Promise<void> {
  const organizerHistory: Message[] = [
    { role: 'user', content: userMessage }
  ];

  for (let i = 0; i < MAX_DELEGATIONS; i++) {
    let organizerResponse: any;
    try {
      organizerResponse = await callAgent(organizer, organizerHistory);
    } catch (err: any) {
      onEvent({ type: 'error', content: `Organizer error: ${err.message}` });
      return;
    }

    if (organizerResponse.thought) {
      onEvent({ type: 'organizer_thought', agent: organizer.name, role: 'Organizer', content: organizerResponse.thought });
    }
    if (organizerResponse.message) {
      onEvent({ type: 'organizer_message', agent: organizer.name, role: 'Organizer', content: organizerResponse.message });
    }

    organizerHistory.push({
      role: 'assistant',
      content: JSON.stringify(organizerResponse)
    });

    if (organizerResponse.is_overall_task_done || !organizerResponse.delegate_task) {
      onEvent({ type: 'done', content: '' });
      return;
    }

    const delegation = organizerResponse.delegate_task;
    const targetRole = delegation.target_role;
    const worker = workers.find(w => w.role === targetRole);

    if (!worker) {
      const errorMsg = `No agent configured with role "${targetRole}". Available workers: ${workers.map(w => w.role).join(', ') || 'none'}.`;
      onEvent({ type: 'error', content: errorMsg });
      organizerHistory.push({ role: 'user', content: `[SYSTEM] ${errorMsg}` });
      continue;
    }

    onEvent({
      type: 'delegation',
      agent: organizer.name,
      role: 'Organizer',
      content: `Delegating to ${worker.name} (${targetRole}): ${delegation.instructions}`
    });

    const workerReport = await runWorker(worker, delegation, workspace, onEvent, executeCommand);

    organizerHistory.push({
      role: 'user',
      content: `[WORKER REPORT from ${worker.name} (${targetRole})]: ${workerReport}`
    });
  }

  onEvent({ type: 'error', content: 'Orchestration stopped: max delegations reached.' });
}

async function runWorker(
  worker: AgentConfig,
  delegation: any,
  workspace: string,
  onEvent: (event: OrchestratorEvent) => void,
  executeCommand: (command: string) => Promise<string>
): Promise<string> {
  const workerPrompt = `${delegation.instructions}${delegation.context ? `\n\nCONTEXT:\n${delegation.context}` : ''}`;
  const workerHistory: Message[] = [
    { role: 'user', content: workerPrompt }
  ];

  if (worker.role === 'Command Executor') {
    return await runCommandExecutorLoop(worker, workerHistory, onEvent, executeCommand);
  }

  try {
    const response = await callAgent(worker, workerHistory);

    if (response.thought) {
      onEvent({ type: 'worker_thought', agent: worker.name, role: worker.role, content: response.thought });
    }

    if (worker.role === 'Developer') {
      return response.report_to_organizer || 'Developer completed the task.';
    }
    if (worker.role === 'Researcher') {
      return response.findings || 'Researcher found no results.';
    }
    return response.report_to_organizer || response.findings || response.message || JSON.stringify(response);
  } catch (err: any) {
    return `Worker error: ${err.message}`;
  }
}

async function runCommandExecutorLoop(
  worker: AgentConfig,
  history: Message[],
  onEvent: (event: OrchestratorEvent) => void,
  executeCommand: (command: string) => Promise<string>
): Promise<string> {
  const MAX_COMMANDS = 15;

  for (let i = 0; i < MAX_COMMANDS; i++) {
    let response: any;
    try {
      response = await callAgent(worker, history);
    } catch (err: any) {
      return `Command Executor error: ${err.message}`;
    }

    if (response.thought) {
      onEvent({ type: 'worker_thought', agent: worker.name, role: 'Command Executor', content: response.thought });
    }

    if (response.command) {
      onEvent({ type: 'worker_command', agent: worker.name, role: 'Command Executor', content: response.command });

      let cmdOutput: string;
      try {
        cmdOutput = await executeCommand(response.command);
      } catch (err: any) {
        cmdOutput = `ERROR: ${err}`;
      }

      onEvent({ type: 'worker_result', agent: worker.name, role: 'Command Executor', content: `$ ${response.command}\n${cmdOutput}` });

      history.push({ role: 'assistant', content: JSON.stringify(response) });
      history.push({ role: 'user', content: `Command output:\n${cmdOutput}` });
    }

    if (response.is_done) {
      return response.report_to_organizer || `Executed ${i + 1} command(s) successfully.`;
    }

    if (!response.command) {
      return response.report_to_organizer || 'No further commands needed.';
    }
  }

  return 'Command Executor stopped: max commands reached.';
}
