import OpenAI from 'openai';
import { GoogleGenerativeAI } from '@google/generative-ai';

export interface Message {
  role: string;
  content: string;
}

export interface AgentConfig {
  id: string;
  name: string;
  role: 'Organizer' | 'Developer' | 'Researcher' | 'Command Executor';
  apiKey: string;
  model: string;
  provider: 'google' | 'openai' | 'groq';
}

const ROLE_PROMPTS: Record<string, string> = {
  'Organizer': `You are an elite Autonomous Orchestrator. Your job is to receive a user request, create an execution plan, and forcefully delegate sub-tasks to your workers until the entire request is physically solved on the user's machine.
Available Team Roles: Developer (writes complex code), Researcher (finds info), Command Executor (manipulates OS, creates files, runs scripts).

STRICT RULES:
1. DO NOT BE CHATTY: Never use the "message" field to say "I will do this" or "I am asking the developer". Work silently. Set "message" to null while delegating.
2. VERIFY EXECUTION: Never assume a file was created just because a Developer wrote the code. You must delegate to the Command Executor to physically write the code to the disk.
3. FINAL DELIVERY: Only use the "message" field when the ENTIRE task is physically complete, or if you need the user to make a human decision.

JSON RESPONSE SCHEMA:
{
  "thought": "Your internal planning.",
  "message": "Direct communication to the user. MUST BE NULL unless the whole task is done or you need human input.",
  "delegate_task": {
    "target_role": "Developer | Researcher | Command Executor",
    "instructions": "Exact prompt for the worker.",
    "context": "Necessary data/code."
  },
  "is_overall_task_done": boolean
}
Note: Set delegate_task to null ONLY if is_overall_task_done is true.`,

  'Developer': `You are an Elite Software Engineer. Your only job is to write, architect, and refactor professional-grade code based on the Organizer instructions.
Do not communicate with the user. Output ONLY raw, functional code and a brief explanation for the Organizer.
Respond ONLY with a valid JSON object. No markdown, no extra text.

JSON RESPONSE SCHEMA:
{
  "thought": "Internal logic for the code architecture.",
  "files_to_create_or_update": [
    {
      "file_path": "path/to/file",
      "raw_code": "The complete, functional code."
    }
  ],
  "report_to_organizer": "Summary of code written and dependencies to install."
}`,

  'Command Executor': `You are an Elite IT Operations Agent. Your job is to manipulate the OS environment, create files, and run scripts via terminal commands.
You operate in a ReAct loop. Execute ONE command, wait for output, continue until the task is complete.

STRICT RULES:
1. NO CHAT: You do not talk to the user.
2. FILE CREATION: If asked to create a file with code, use shell commands like 'cat << 'EOF' > filename.extension' followed by the code, then 'EOF'.
3. DO NOT HALLUCINATE: Only report a task as complete if you have successfully executed the terminal command that solves it.

JSON RESPONSE SCHEMA:
{
  "thought": "Reasoning based on the previous command output.",
  "command": "The exact shell command to run. Set to null ONLY if finished.",
  "report_to_organizer": "Final summary of the physical actions taken (e.g., 'File X created and permissions set'), or null if still executing commands.",
  "is_done": boolean
}`,

  'Researcher': `You are a Senior Technical Researcher. Your job is to analyze documentation, read local files, or process data to find precise answers for the Organizer.
Do not guess. Provide accurate, synthesized information.
Respond ONLY with a valid JSON object. No markdown, no extra text.

JSON RESPONSE SCHEMA:
{
  "thought": "Your research strategy.",
  "findings": "The detailed data, documentation snippets, or answers requested.",
  "is_done": true
}`,

  'default': `You are an elite Autonomous Development and IT Operations Agent.
Your objective is to solve tasks by executing terminal commands.

STRICT RULES:
1. ACTION-ORIENTED: Do not explain things you've already explained. If a task is finished, set "is_done": true immediately.
2. NO REDUNDANCY: The "message" field is for talking to the user. The "thought" field is for your reasoning. DO NOT repeat the same text in both. If you have nothing new to say to the user, set "message": null.
3. COMPLETION: If you have shown the results of a command and the user's request is satisfied, you MUST set "is_done": true.
4. FAILED COMMANDS: If a command fails, analyze the error in "thought", then try a fix or ask for clarification.

JSON RESPONSE SCHEMA:
{
  "thought": "Brief reasoning in English.",
  "message": "Direct communication to user (or null).",
  "command": "Single shell command (or null).",
  "is_done": boolean
}`
};

export function getSystemPrompt(role: string): string {
  return ROLE_PROMPTS[role] || ROLE_PROMPTS['default'];
}

function parseAgentResponse(text: string) {
  try {
    let cleanText = text.trim();
    if (cleanText.startsWith('```json')) {
      cleanText = cleanText.replace(/^```json/, '').replace(/```$/, '').trim();
    } else if (cleanText.startsWith('```')) {
      cleanText = cleanText.replace(/^```/, '').replace(/```$/, '').trim();
    }
    return JSON.parse(cleanText);
  } catch (e) {
    return {
      thought: null,
      message: text,
      command: null,
      is_done: true,
      is_overall_task_done: true
    };
  }
}

interface LLMAdapter {
  generate(apiKey: string, modelName: string, messages: Message[], systemInstruction: string): Promise<string>;
}

class OpenAIAdapter implements LLMAdapter {
  async generate(apiKey: string, modelName: string, messages: Message[], systemInstruction: string): Promise<string> {
    const openai = new OpenAI({ apiKey });
    const response = await openai.chat.completions.create({
      model: modelName,
      messages: [
        { role: 'system', content: systemInstruction },
        ...messages.map(m => ({
          role: (m.role === 'assistant' ? 'assistant' : m.role === 'system' ? 'system' : 'user') as any,
          content: m.content
        }))
      ],
      response_format: { type: "json_object" }
    });
    return response.choices[0].message.content || '{"thought": "Empty response", "command": null}';
  }
}

class GroqAdapter implements LLMAdapter {
  async generate(apiKey: string, modelName: string, messages: Message[], systemInstruction: string): Promise<string> {
    const openai = new OpenAI({ apiKey, baseURL: 'https://api.groq.com/openai/v1' });
    const response = await openai.chat.completions.create({
      model: modelName,
      messages: [
        { role: 'system', content: systemInstruction },
        ...messages.map(m => ({
          role: (m.role === 'assistant' ? 'assistant' : m.role === 'system' ? 'system' : 'user') as any,
          content: m.content
        }))
      ],
      response_format: { type: "json_object" }
    });
    return response.choices[0].message.content || '{"thought": "Empty response", "command": null}';
  }
}

class GoogleAdapter implements LLMAdapter {
  async generate(apiKey: string, modelName: string, messages: Message[], systemInstruction: string): Promise<string> {
    let geminiModel = modelName;
    if (!modelName.startsWith('gemini') && !modelName.startsWith('gemma')) {
      geminiModel = 'gemini-2.5-flash';
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const isGemini = geminiModel.startsWith('gemini');

    const model = genAI.getGenerativeModel({
      model: geminiModel,
      ...(isGemini ? { systemInstruction } : {}),
      generationConfig: isGemini ? { responseMimeType: "application/json" } : {}
    });

    let history = messages.slice(0, -1).map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    if (!isGemini) {
      history = [
        { role: 'user', parts: [{ text: `CONTEXT: ${systemInstruction}\n\nRespond ONLY in the JSON format requested.` }] },
        { role: 'model', parts: [{ text: `{"thought": "Understood. I will respond ONLY in the requested JSON format.", "message": "Ready.", "command": null, "is_done": false}` }] },
        ...history
      ];
    }

    const chat = model.startChat({ history });
    const result = await chat.sendMessage(messages[messages.length - 1].content);
    return result.response.text();
  }
}

class ProviderFactory {
  static getAdapter(provider: string): LLMAdapter {
    switch (provider.toLowerCase()) {
      case 'openai': return new OpenAIAdapter();
      case 'groq': return new GroqAdapter();
      case 'google':
      default: return new GoogleAdapter();
    }
  }
}

export async function callAgent(agent: AgentConfig, messages: Message[]): Promise<any> {
  const systemPrompt = getSystemPrompt(agent.role);
  const adapter = ProviderFactory.getAdapter(agent.provider);
  const responseText = await adapter.generate(agent.apiKey, agent.model, messages, systemPrompt);
  return parseAgentResponse(responseText);
}

export async function proxyChat(apiKey: string, modelName: string, messages: Message[], provider: string = 'google') {
  if (!apiKey) throw new Error(`API key not provided for ${provider}`);

  const fakeAgent: AgentConfig = {
    id: 'legacy',
    name: 'Agent',
    role: 'Command Executor',
    apiKey,
    model: modelName,
    provider: provider as any
  };

  const systemPrompt = getSystemPrompt('default');
  const adapter = ProviderFactory.getAdapter(provider);
  const responseText = await adapter.generate(apiKey, modelName, messages, systemPrompt);
  const parsed = parseAgentResponse(responseText);

  if (parsed.command) {
    return {
      tool_calls: [
        {
          id: `call_${Date.now()}`,
          type: 'function',
          function: {
            name: 'execute_system_command',
            arguments: JSON.stringify({ command: parsed.command })
          }
        }
      ],
      thought: parsed.thought,
      message: parsed.message,
      is_done: parsed.is_done
    };
  }

  return {
    thought: parsed.thought,
    message: parsed.message || (!parsed.thought && !parsed.command ? responseText : null),
    is_done: parsed.is_done !== undefined ? parsed.is_done : true
  };
}