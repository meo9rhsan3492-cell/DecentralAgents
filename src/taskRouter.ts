/**
 * TaskRouter - 智能任务路由
 * 
 * 基于 LLM 的任务分配，让 Agent 自主决定如何协作
 */

import { EventEmitter } from "events";
import { MessageBus } from "./messageBus.js";
import { EventSystem } from "./eventSystem.js";
import { AgentRegistry, Agent } from "./agentRegistry.js";

export interface Task {
  id: string;
  description: string;
  requirements?: string[];
  priority?: "low" | "medium" | "high";
  deadline?: number;
  parentTaskId?: string;
  metadata?: Record<string, any>;
}

export interface TaskOffer {
  taskId: string;
  agentId: string;
  agentName: string;
  capabilities: string[];
  reason: string;
  confidence: number;
}

export interface RouteDecision {
  task: Task;
  selectedAgent?: Agent;
  reason: string;
  alternatives?: Agent[];
}

export class TaskRouter extends EventEmitter {
  private messageBus: MessageBus;
  private events: EventSystem;
  private registry: AgentRegistry;
  private pendingTasks: Map<string, Task> = new Map();
  private taskOffers: Map<string, TaskOffer[]> = new Map();
  private pendingSeekHelp: Map<string, {
    resolve: (agents: string[]) => void;
    timeout: NodeJS.Timeout;
  }> = new Map();

  constructor(messageBus: MessageBus, events: EventSystem, registry: AgentRegistry) {
    super();
    this.messageBus = messageBus;
    this.events = events;
    this.registry = registry;
    
    this.setupListeners();
  }

  private setupListeners(): void {
    // 监听任务请求
    this.events.on("task_request", async (data: any, senderId: string) => {
      await this.handleTaskRequest(data, senderId);
    });
    
    // 监听任务报价（Agent 主动请求任务）
    this.events.on("task_offer", async (data: any, senderId: string) => {
      await this.handleTaskOffer(data, senderId);
    });
    
    // 监听寻求帮助
    this.events.on("seek_help", async (data: any, senderId: string) => {
      await this.handleSeekHelp(data, senderId);
    });
    
    // 监听帮助响应
    this.events.on("help_response", async (data: any, senderId: string) => {
      await this.handleHelpResponse(data, senderId);
    });
  }

  /**
   * 发布任务
   */
  async publishTask(task: Task): Promise<void> {
    this.pendingTasks.set(task.id, task);
    
    // 广播任务给所有 Agent
    await this.events.publish("task_request", {
      taskId: task.id,
      description: task.description,
      requirements: task.requirements,
      priority: task.priority,
      deadline: task.deadline
    });
    
    console.log(`[TaskRouter] Published task: ${task.id} - ${task.description}`);
  }

  /**
   * 广播寻求帮助
   */
  async seekHelp(taskDescription: string, requirements?: string[], myCapabilities?: string[]): Promise<string[]> {
    const requestId = `seek_${Date.now()}`;
    
    // 广播寻求帮助
    await this.events.publish("seek_help", {
      requestId,
      taskDescription,
      requirements: requirements || [],
      myCapabilities: myCapabilities || []
    });
    
    // 等待响应
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        this.pendingSeekHelp.delete(requestId);
        resolve([]);
      }, 10000); // 10 秒超时
      
      this.pendingSeekHelp.set(requestId, {
        resolve,
        timeout
      });
    });
  }

  /**
   * 响应帮助请求
   */
  async respondToHelp(requestId: string, canHelp: boolean, reason?: string): Promise<void> {
    await this.events.publish("help_response", {
      requestId,
      agentId: this.registry.getAgent("")?.id,
      canHelp,
      reason
    });
  }

  /**
   * 提交任务报价（Agent 主动请求任务）
   */
  async submitTaskOffer(taskId: string, reason: string, confidence: number = 0.8): Promise<void> {
    await this.events.publish("task_offer", {
      taskId,
      agentId: this.registry.getAgent("")?.id || "unknown",
      reason,
      confidence
    });
  }

  /**
   * 智能路由 - 选择最合适的 Agent
   */
  async routeTask(task: Task): Promise<RouteDecision> {
    const availableAgents = this.registry.getAvailableAgents();
    
    if (availableAgents.length === 0) {
      return {
        task,
        reason: "No available agents"
      };
    }
    
    // 根据要求过滤
    let candidates = availableAgents;
    if (task.requirements && task.requirements.length > 0) {
      candidates = availableAgents.filter(agent => 
        task.requirements!.some(req => 
          agent.capabilities.some(c => c.toLowerCase().includes(req.toLowerCase()))
        )
      );
      
      if (candidates.length === 0) {
        candidates = availableAgents; // 没有匹配的，回退到所有
      }
    }
    
    // 简单路由策略：选择最匹配的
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

  /**
   * 计算 Agent 和任务的匹配度
   */
  private calculateMatchScore(agent: Agent, task: Task): number {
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
    
    // 在线状态加分
    if (agent.status.state === "available") {
      score += 0.5;
    }
    
    return score;
  }

  /**
   * 处理任务请求
   */
  private async handleTaskRequest(data: any, senderId: string): Promise<void> {
    // 可以在这里实现自动响应逻辑
    console.log(`[TaskRouter] Received task request: ${data.taskId}`);
  }

  /**
   * 处理任务报价
   */
  private async handleTaskOffer(data: any, senderId: string): Promise<void> {
    const { taskId, agentId, reason, confidence } = data;
    
    if (!this.taskOffers.has(taskId)) {
      this.taskOffers.set(taskId, []);
    }
    
    this.taskOffers.get(taskId)!.push({
      taskId,
      agentId,
      agentName: this.registry.getAgent(agentId)?.name || agentId,
      capabilities: this.registry.getAgent(agentId)?.capabilities || [],
      reason,
      confidence
    });
    
    // 收集到足够多的报价后，选择最佳
    const offers = this.taskOffers.get(taskId)!;
    if (offers.length >= 2) {
      // 选择置信度最高的
      offers.sort((a, b) => b.confidence - a.confidence);
      const best = offers[0];
      
      this.emit("taskAssigned", {
        taskId,
        agentId: best.agentId,
        reason: best.reason
      });
      
      // 清理
      this.taskOffers.delete(taskId);
    }
  }

  /**
   * 处理寻求帮助
   */
  private async handleSeekHelp(data: any, senderId: string): Promise<void> {
    const { requestId, taskDescription, requirements, myCapabilities } = data;
    
    // 检查是否能帮助
    if (myCapabilities && requirements) {
      const canHelp = requirements.some((req: string) => 
        myCapabilities.some((cap: string) => 
          cap.toLowerCase().includes(req.toLowerCase())
        )
      );
      
      if (canHelp) {
        await this.events.publish("help_response", {
          requestId,
          agentId: this.registry.getAgent("")?.id,
          canHelp: true,
          reason: `My capabilities: ${myCapabilities.join(", ")}`
        });
      }
    }
  }

  /**
   * 处理帮助响应
   */
  private async handleHelpResponse(data: any, senderId: string): Promise<void> {
    const { requestId, agentId, canHelp, reason } = data;
    
    const pending = this.pendingSeekHelp.get(requestId);
    if (pending && canHelp) {
      clearTimeout(pending.timeout);
      
      const agents = pending.resolve([agentId]);
      this.pendingSeekHelp.delete(requestId);
    }
  }

  /**
   * 获取待处理任务
   */
  getPendingTasks(): Task[] {
    return Array.from(this.pendingTasks.values());
  }

  /**
   * 获取任务报价
   */
  getTaskOffers(taskId: string): TaskOffer[] {
    return this.taskOffers.get(taskId) || [];
  }
}
