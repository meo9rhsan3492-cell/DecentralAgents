/**
 * TaskRouter - 智能任务路由
 */

const { EventEmitter } = require('events');

class TaskRouter extends EventEmitter {
  constructor(messageBus, events, registry) {
    super();
    this.messageBus = messageBus;
    this.events = events;
    this.registry = registry;
    this.pendingTasks = new Map();
    this.taskOffers = new Map();
    this.pendingSeekHelp = new Map();
    
    this.setupListeners();
  }

  setupListeners() {
    this.events.on("task_request", async (data, senderId) => {
      await this.handleTaskRequest(data, senderId);
    });
    
    this.events.on("task_offer", async (data, senderId) => {
      await this.handleTaskOffer(data, senderId);
    });
    
    this.events.on("seek_help", async (data, senderId) => {
      await this.handleSeekHelp(data, senderId);
    });
    
    this.events.on("help_response", async (data, senderId) => {
      await this.handleHelpResponse(data, senderId);
    });
  }

  async publishTask(task) {
    this.pendingTasks.set(task.id, task);
    
    await this.events.publish("task_request", {
      taskId: task.id,
      description: task.description,
      requirements: task.requirements,
      priority: task.priority,
      deadline: task.deadline
    }, this.registry.config.agentId);
    
    console.log(`[TaskRouter] Published task: ${task.id} - ${task.description}`);
  }

  async seekHelp(taskDescription, requirements, myCapabilities) {
    const requestId = `seek_${Date.now()}`;
    
    await this.events.publish("seek_help", {
      requestId,
      taskDescription,
      requirements: requirements || [],
      myCapabilities: myCapabilities || []
    }, this.registry.config.agentId);
    
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        this.pendingSeekHelp.delete(requestId);
        resolve([]);
      }, 10000);
      
      this.pendingSeekHelp.set(requestId, { resolve, timeout });
    });
  }

  async respondToHelp(requestId, canHelp, reason) {
    await this.events.publish("help_response", {
      requestId,
      agentId: this.registry.config.agentId,
      canHelp,
      reason
    }, this.registry.config.agentId);
  }

  async submitTaskOffer(taskId, reason, confidence = 0.8) {
    await this.events.publish("task_offer", {
      taskId,
      agentId: this.registry.config.agentId,
      reason,
      confidence
    }, this.registry.config.agentId);
  }

  async routeTask(task) {
    const availableAgents = this.registry.getAvailableAgents();
    
    if (availableAgents.length === 0) {
      return { task, reason: "No available agents" };
    }
    
    let candidates = availableAgents;
    if (task.requirements && task.requirements.length > 0) {
      candidates = availableAgents.filter(agent => 
        task.requirements.some(req => 
          agent.capabilities.some(c => c.toLowerCase().includes(req.toLowerCase()))
        )
      );
      
      if (candidates.length === 0) {
        candidates = availableAgents;
      }
    }
    
    let selectedAgent = candidates[0];
    let bestMatch = 0;
    
    for (const agent of candidates) {
      const match = this.calculateMatchScore(agent, task);
      if (match > bestMatch) {
        bestMatch = match;
        selectedAgent = agent;
      }
    }
    
    return {
      task,
      selectedAgent,
      reason: `Selected ${selectedAgent.name} with match score ${bestMatch}`,
      alternatives: candidates.filter(a => a.id !== selectedAgent?.id)
    };
  }

  calculateMatchScore(agent, task) {
    let score = 0;
    
    if (task.requirements) {
      for (const req of task.requirements) {
        for (const cap of agent.capabilities) {
          if (cap.toLowerCase().includes(req.toLowerCase())) {
            score += 1;
          }
        }
      }
    }
    
    if (agent.status.state === "available") {
      score += 0.5;
    }
    
    return score;
  }

  async handleTaskRequest(data, senderId) {
    console.log(`[TaskRouter] Received task request: ${data.taskId}`);
  }

  async handleTaskOffer(data, senderId) {
    const { taskId, agentId, reason, confidence } = data;
    
    if (!this.taskOffers.has(taskId)) {
      this.taskOffers.set(taskId, []);
    }
    
    this.taskOffers.get(taskId).push({
      taskId,
      agentId,
      agentName: this.registry.getAgent(agentId)?.name || agentId,
      capabilities: this.registry.getAgent(agentId)?.capabilities || [],
      reason,
      confidence
    });
    
    const offers = this.taskOffers.get(taskId);
    if (offers.length >= 2) {
      offers.sort((a, b) => b.confidence - a.confidence);
      const best = offers[0];
      
      this.emit("taskAssigned", { taskId, agentId: best.agentId, reason: best.reason });
      this.taskOffers.delete(taskId);
    }
  }

  async handleSeekHelp(data, senderId) {
    const { requestId, requirements, myCapabilities } = data;
    
    if (myCapabilities && requirements) {
      const canHelp = requirements.some(req => 
        myCapabilities.some(cap => cap.toLowerCase().includes(req.toLowerCase()))
      );
      
      if (canHelp) {
        await this.events.publish("help_response", {
          requestId,
          agentId: this.registry.config.agentId,
          canHelp: true,
          reason: `My capabilities: ${myCapabilities.join(", ")}`
        }, this.registry.config.agentId);
      }
    }
  }

  async handleHelpResponse(data, senderId) {
    const { requestId, agentId, canHelp } = data;
    
    const pending = this.pendingSeekHelp.get(requestId);
    if (pending && canHelp) {
      clearTimeout(pending.timeout);
      pending.resolve([agentId]);
      this.pendingSeekHelp.delete(requestId);
    }
  }

  getPendingTasks() {
    return Array.from(this.pendingTasks.values());
  }

  getTaskOffers(taskId) {
    return this.taskOffers.get(taskId) || [];
  }
}

module.exports = { TaskRouter };
