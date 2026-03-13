/**
 * DecentralAgents - 去中心化多 Agent 协作系统
 * 
 * 核心特点：
 * 1. P2P 消息通信 - Agent 之间直接对话
 * 2. 事件驱动 - 通过事件触发协作
 * 3. 共享知识库 - 所有 Agent 共享上下文
 * 4. 智能任务路由 - LLM 自主决定任务分配
 */

import { EventEmitter } from "events";
import { MessageBus, Message, MessageType } from "./messageBus.js";
import { EventSystem } from "./eventSystem.js";
import { SharedMemory } from "./sharedMemory.js";
import { AgentRegistry, Agent } from "./agentRegistry.js";
import { TaskRouter } from "./taskRouter.js";

export interface DecentralAgentsConfig {
  /** 当前 Agent ID */
  agentId: string;
  /** Agent 能力标签 */
  capabilities?: string[];
  /** Agent 友好名称 */
  name?: string;
  /** 网络模式: local=本地, lan=局域网, cloud=云端 */
  networkMode?: "local" | "lan" | "cloud";
  /** 通信端口 */
  port?: number;
  /** 对等节点列表 */
  peers?: PeerConfig[];
  /** 共享内存配置 */
  memory?: SharedMemoryConfig;
}

export interface PeerConfig {
  agentId: string;
  address: string;
  capabilities?: string[];
}

export interface SharedMemoryConfig {
  /** 存储类型: memory | file | redis */
  storage?: "memory" | "file" | "redis";
  /** 文件存储路径 (当 storage=file 时) */
  filePath?: string;
}

export class DecentralAgents extends EventEmitter {
  /** 当前 Agent ID */
  public readonly agentId: string;
  /** 当前 Agent 能力 */
  public capabilities: string[];
  /** Agent 名称 */
  public name: string;
  
  /** 消息总线 */
  public messageBus: MessageBus;
  /** 事件系统 */
  public events: EventSystem;
  /** 共享内存 */
  public memory: SharedMemory;
  /** Agent 注册表 */
  public registry: AgentRegistry;
  /** 任务路由器 */
  public router: TaskRouter;
  
  private config: DecentralAgentsConfig;
  private started: boolean = false;

  constructor(config: DecentralAgentsConfig) {
    super();
    
    this.config = {
      networkMode: "local",
      port: 18790,
      capabilities: [],
      memory: { storage: "memory" },
      ...config
    };
    
    this.agentId = config.agentId;
    this.capabilities = config.capabilities || [];
    this.name = config.name || config.agentId;
    
    // 初始化各个组件
    this.messageBus = new MessageBus({
      agentId: this.agentId,
      port: this.config.port,
      peers: this.config.peers,
      networkMode: this.config.networkMode
    });
    
    this.events = new EventSystem(this.messageBus);
    this.memory = new SharedMemory(this.config.memory);
    this.registry = new AgentRegistry(this.messageBus, {
      agentId: this.agentId,
      capabilities: this.capabilities,
      name: this.name
    });
    this.router = new TaskRouter(this.messageBus, this.events, this.registry);
    
    // 设置事件转发
    this.setupEventForwarding();
  }

  private setupEventForwarding(): void {
    // 接收到的消息转发为本地事件
    this.messageBus.on("message", (msg: Message) => {
      if (msg.senderId !== this.agentId) {
        this.emit("message", msg);
        
        // 转发特定类型的消息
        if (msg.type === MessageType.Request) {
          this.emit("request", msg);
        } else if (msg.type === MessageType.Response) {
          this.emit("response", msg);
        } else if (msg.type === MessageType.Event) {
          this.emit(msg.payload.event as string, msg.payload.data);
        } else if (msg.type === MessageType.Broadcast) {
          this.emit("broadcast", msg);
        }
      }
    });
  }

  /**
   * 启动 DecentralAgents
   */
  async start(): Promise<void> {
    if (this.started) {
      console.warn(`[DecentralAgents] ${this.agentId} already started`);
      return;
    }
    
    console.log(`[DecentralAgents] Starting ${this.agentId}...`);
    console.log(`[DecentralAgents] Capabilities: ${this.capabilities.join(", ")}`);
    console.log(`[DecentralAgents] Network mode: ${this.config.networkMode}`);
    
    // 启动消息总线
    await this.messageBus.start();
    
    // 注册到网络
    await this.registry.register();
    
    // 定期广播自己的存在 (用于发现新节点)
    this.startDiscovery();
    
    this.started = true;
    console.log(`[DecentralAgents] ${this.agentId} started successfully!`);
    
    this.emit("started");
  }

  /**
   * 停止 DecentralAgents
   */
  async stop(): Promise<void> {
    if (!this.started) return;
    
    console.log(`[DecentralAgents] Stopping ${this.agentId}...`);
    
    // 注销注册
    await this.registry.unregister();
    
    // 停止消息总线
    await this.messageBus.stop();
    
    this.started = false;
    console.log(`[DecentralAgents] ${this.agentId} stopped`);
    
    this.emit("stopped");
  }

  /**
   * 发送消息给指定 Agent
   */
  async sendTo(recipientId: string, action: string, payload?: any): Promise<void> {
    await this.messageBus.send(recipientId, MessageType.Request, {
      action,
      data: payload
    });
  }

  /**
   * 回复消息
   */
  async reply(senderId: string, action: string, payload?: any): Promise<void> {
    await this.messageBus.send(senderId, MessageType.Response, {
      action,
      data: payload
    });
  }

  /**
   * 广播消息给所有 Agent
   */
  async broadcast(action: string, payload?: any): Promise<void> {
    await this.messageBus.broadcast(MessageType.Broadcast, {
      action,
      data: payload
    });
  }

  /**
   * 发布事件
   */
  async publish(eventName: string, data?: any): Promise<void> {
    await this.events.publish(eventName, data, this.agentId);
  }

  /**
   * 订阅事件
   */
  on(event: string, handler: (data: any, senderId: string) => void | Promise<void>): void {
    this.events.on(event, handler);
  }

  /**
   * 取消订阅
   */
  off(event: string, handler?: Function): void {
    if (handler) {
      this.events.off(event, handler);
    } else {
      this.events.removeAllListeners(event);
    }
  }

  /**
   * 广播寻求帮助
   */
  async seekHelp(task: string, requirements?: string[]): Promise<string[]> {
    const response = await this.router.seekHelp(task, requirements, this.capabilities);
    return response;
  }

  /**
   * 加入任务池 (让其他 Agent 可以分配任务给我)
   */
  async joinTaskPool(tasks: string[]): Promise<void> {
    await this.registry.updateStatus({
      state: "available",
      tasks,
      capabilities: this.capabilities
    });
  }

  /**
   * 离开任务池
   */
  async leaveTaskPool(): Promise<void> {
    await this.registry.updateStatus({
      state: "busy",
      tasks: [],
      capabilities: this.capabilities
    });
  }

  /**
   * 获取所有在线 Agent
   */
  getOnlineAgents(): Agent[] {
    return this.registry.getOnlineAgents();
  }

  /**
   * 根据能力查找 Agent
   */
  findAgentsByCapability(capability: string): Agent[] {
    return this.registry.findByCapability(capability);
  }

  // 定期广播发现
  private startDiscovery(): void {
    // 每 30 秒广播一次自己的存在
    setInterval(async () => {
      if (this.started) {
        await this.registry.heartbeat();
      }
    }, 30000);
  }
}

export { MessageBus, Message, MessageType } from "./messageBus.js";
export { EventSystem } from "./eventSystem.js";
export { SharedMemory } from "./sharedMemory.js";
export { AgentRegistry, Agent } from "./agentRegistry.js";
export { TaskRouter } from "./taskRouter.js";
