/**
 * Local Diagnostic Agent for Industrial Facility
 * Implements strict direct-response rules for factory telemetry.
 */

export async function answerQuestion(question: string, data: any) {
  const q = question.toLowerCase();
  
  // 0. Detect Greeting / Introduction
  const greetings = ['hello', 'hi', 'hey', 'greetings', 'bonjour', 'salut', 'start', 'intro'];
  const isGreeting = greetings.some(g => q === g || q.startsWith(g + ' '));
  
  if (isGreeting) {
    return "I'm your local diagnostic assistant. I can check machine status, temperature, who is online, or active alerts. How can I help you today?";
  }

  // Ensure data structure
  const machines = data.machines || [];
  const alerts = data.alerts || data.recentAlerts || [];
  const workers = data.workers || [];

  // 1. Machine Temperature Query
  if (q.includes('temp')) {
    const machineMatch = q.match(/mach\d+/i) || q.match(/machine\s*(\d+)/i) || q.match(/#(\d+)/);
    if (machineMatch) {
      const rawNum = machineMatch[1] || machineMatch[0].replace(/[^0-9]/g, '');
      const mId = 'MACH' + rawNum.padStart(3, '0');
      const machine = machines.find((m: any) => m.id === mId || m.id.toUpperCase() === mId);
      
      if (machine) {
        return `${machine.name}: ${machine.parameters?.temperature || 'N/A'}°C.`;
      }
      return `No data available for Machine ${rawNum}.`;
    }
    return "No data available for that machine.";
  }

  // 2. Worker Availability Query
  if (q.includes('online') || q.includes('who') || q.includes('worker') || q.includes('operator')) {
    const onlineWorkers = workers.filter((w: any) => w.isOnline || w.is_online);
    if (onlineWorkers.length === 0) {
      return "No workers are currently online.";
    }
    return `Online workers: ${onlineWorkers.map((w: any) => w.name).join(', ')}.`;
  }

  // 3. Machine Status Query
  if (q.includes('status') || q.includes('état')) {
    const machineMatch = q.match(/mach\d+/i) || q.match(/machine\s*(\d+)/i) || q.match(/#(\d+)/);
    if (machineMatch) {
      const rawNum = machineMatch[1] || machineMatch[0].replace(/[^0-9]/g, '');
      const mId = 'MACH' + rawNum.padStart(3, '0');
      const machine = machines.find((m: any) => m.id === mId || m.id.toUpperCase() === mId);
      
      if (machine) {
        return `${machine.name} status: ${machine.status.toUpperCase()}.`;
      }
      return `No data available for Machine ${rawNum}.`;
    }
    
    // General Status if no specific machine mentioned
    const running = machines.filter((m: any) => m.status === 'NORMAL').length;
    return `Factory Status: ${running}/${machines.length} machines running normally.`;
  }

  // 4. Active Alerts Query
  if (q.includes('alert') || q.includes('problem') || q.includes('warning') || q.includes('error')) {
    if (alerts.length === 0) {
      return "No active alerts recorded.";
    }
    return `Active Alerts: ${alerts.map((a: any) => `[${a.severity || a.type}] ${a.message || a.type}`).join('; ')}.`;
  }

  // 5. General / Catch-all
  return "I can answer specific questions about machine temperatures, statuses, worker availability, or alerts. Please specify what you need (e.g., 'temperature of Machine 2').";
}
