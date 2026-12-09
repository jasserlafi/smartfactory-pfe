import { getAllMachines }    from '../models/Machine.js';
import { getRecentAlerts }  from '../models/Alert.js';
import { getAllWorkers }     from '../models/Worker.js';

export interface AIContext {
  machines?:     unknown[];
  recentAlerts?: unknown[];
  workers?:      unknown[];
  timestamp?:    string;
}

export async function buildFactoryContext(): Promise<AIContext> {
  const [machines, recentAlerts, workers] = await Promise.all([
    getAllMachines(),
    getRecentAlerts(10),
    getAllWorkers(),
  ]);
  return { machines, recentAlerts, workers, timestamp: new Date().toISOString() };
}

export async function runAIAnalysis(
  prompt: string,
  context: AIContext
): Promise<string> {
  const { answerQuestion } = await import('../../src/lib/qa-agent.js');
  return answerQuestion(prompt, context);
}
