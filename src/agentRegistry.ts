/**
 * AgentRegistry - Agent 注册与发现
 * 
 * 管理网络中所有 Agent 的注册、发现和状态
 */

import { EventEmitter } from "events";
import { MessageBus, MessageType } from "./messageBus.js";

export interface AgentStatus {
  state: "online" | "offline" | "busy" | "available";
  tasks?: string[];
  capabilities?: string[];
  lastSeen?: number;
}

export interface Agent {
  id: string;
  name: string;
  address?: string;
  capabilities: string[];
  status: AgentStatus;
  lastSeen: number;
}

export interface RegistryConfig {
  agentId: string;
  capabilities?: string[];
  name?: string;
}

export class AgentRegistry extends EventEmitter {
  private messageBus: MessageBus;
  private config: RegistryConfig;
  private agents: Map<string, Agent> = new Map();
  private myStatus: AgentStatus = {
    state: "online",
    capabilities: []
  };

  constructor(messageBus: MessageBus, config: RegistryConfig) {
    super();
    this.messageBus = messageBus;
    this.config = {
      capabilities: [],
      name: config.agentId,
      ...config
    };
    
    // 监听网络消息
    this.setupListeners();
  }

  private setupListeners(): void {
    this.messageBus.on("message", (msg: any) => {
      if (msg.type === MessageType.Register) {
        this.handleRegister(msg);
      } else if (msg.type === MessageType.Heartbeat) {
        this.handleHeartbeat(msg);
      }
    });
  }

  /**
   * 注册到网络
   */
  async register(): Promise<void> {
    this.myStatus = {
      state: "online",
      capabilities: this.config.capabilities || []
    };
    
    await this.messageBus.send("broadcast", MessageType.Register, {
      agentId: this.config.agentId,
      name: this.config.name,
      capabilities: this.config.capabilities
    });
    
    console.log(`[AgentRegistry] Registered ${this.config.agentId}`);
  }

  /**
   * 注销
   */
  async unregister(): Promise<void> {
    this.myStatus = {
      state: "offline",
      capabilities: []
    };
    
    await this.messageBus.send("broadcast", MessageType.Register, {
      agentId: this.config.agentId,
      status: "offline"
    });
  }

  /**
   * 发送心跳
   */
  async heartbeat(): Promise<void> {
    await this.messageBus.heartbeat();
  }

  /**
   * 更新状态
   */
  async updateStatus(status: Partial<AgentStatus>): Promise<void> {
    this.myStatus = { ...this.myStatus, ...status };
    
    // 广播状态更新
    await this.messageBus.send("broadcast", MessageType.Register, {
      agentId: this.config.agentId,
      status: this.myStatus
    });
  }

  /**
   * 处理注册消息
   */
  private handleRegister(msg: any): void {
    const { agentId, name, capabilities, status } = msg.payload;
    
    if (agentId === this.config.agentId) return;
    
    const agent: Agent = {
      id: agentId,
      name: name || agentId,
      capabilities: capabilities || [],
      status: status || { state: "online" },
      lastSeen: Date.now()
    };
    
    const existing = this.agents.get(agentId);
    this.agents.set(agentId, agent);
    
    if (!existing) {
      console.log(`[AgentRegistry] New agent joined: ${agentId}`);
      this.emit("agentJoined", agent);
    } else {
      this.emit("agentUpdated", agent);
    }
  }

  /**
   * 处理心跳消息
   */
  private handleHeartbeat(msg: any): void {
    const { agentId } = msg.payload;
    
    const agent = this.agents.get(agentId);
    if (agent) {
      agent.lastSeen = Date.now();
      agent.status.lastSeen = Date.now();
    }
  }

  /**
   * 获取所有在线 Agent
   */
  getOnlineAgents(): Agent[] {
    // 清理超时的 Agent（超过 2 分钟）
    const now = Date.now();
    const timeout = 2 * 60 * 1000;
    
    for (const [id, agent] of this.agents) {
      if (now - agent.lastSeen > timeout) {
        this.agents.delete(id);
        this.emit("agentLeft", id);
      }
    }
    
    return Array.from(this.agents.values());
  }

  /**
   * 根据 ID 获取 Agent
   */
  getAgent(agentId: string): Agent | null {
    return this.agents.get(agentId) || null;
  }

  /**
   * 根据能力查找 Agent
   */
  findByCapability(capability: string): Agent[] {
    return Array.from(this.agents.values())
      .filter(agent => 
        agent.capabilities.includes(capability) ||
        agent.capabilities.some(c => c.toLowerCase().includes(capability.toLowerCase()))
      );
  }

  /**
   * 根据状态查找 Agent
   */
  findByStatus(status: AgentStatus["state"]): Agent[] {
    return Array.from(this.agents.values())
      .filter(agent => agent.status.state === status);
  }

  /**
   * 获取可用 Agent（状态为 available 或 online）
   */
  getAvailableAgents(): Agent[] {
    return Array.from(this.agents.values())
      .filter(agent => 
        agent.status.state === "available" || 
        agent.status.state === "online"
      );
  }

  /**
   * 获取 Agent 数量
   */
  getCount(): number {
    return this.agents.size;
  }

  /**
   * 获取所有 Agent（不过滤）
   */
  getAllAgents(): Agent[] {
    return Array.from(this.agents.values());
  }
}
