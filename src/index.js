/**
 * DecentralAgents - 去中心化多 Agent 协作系统
 * 
 * 核心特点：
 * 1. P2P 消息通信 - Agent 之间直接对话
 * 2. 事件驱动 - 通过事件触发协作
 * 3. 共享知识库 - 所有 Agent 共享上下文
 * 4. 智能任务路由 - LLM 自主决定任务分配
 */

const { EventEmitter } = require('events');
const { MessageBus, MessageType } = require('./messageBus.js');
const { EventSystem } = require('./eventSystem.js');
const { SharedMemory } = require('./sharedMemory.js');
const { AgentRegistry } = require('./agentRegistry.js');
const { TaskRouter } = require('./taskRouter.js');

class DecentralAgents extends EventEmitter {
  constructor(config = {}) {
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

  setupEventForwarding() {
    // 接收到的消息转发为本地事件
    this.messageBus.on("message", (msg) => {
      if (msg.senderId !== this.agentId) {
        this.emit("message", msg);
        
        // 转发特定类型的消息
        if (msg.type === MessageType.Request) {
          this.emit("request", msg);
        } else if (msg.type === MessageType.Response) {
          this.emit("response", msg);
        } else if (msg.type === MessageType.Event) {
          this.emit(msg.payload.event, msg.payload.data);
        } else if (msg.type === MessageType.Broadcast) {
          this.emit("broadcast", msg);
        }
      }
    });
  }

  async start() {
    if (this.started) {
      console.warn(`[DecentralAgents] ${this.agentId} already started`);
      return;
    }
    
    console.log(`[DecentralAgents] Starting ${this.agentId}...`);
    console.log(`[DecentralAgents] Capabilities: ${this.capabilities.join(", ")}`);
    console.log(`[DecentralAgents] Network mode: ${this.config.networkMode}`);
    
    await this.messageBus.start();
    await this.registry.register();
    this.startDiscovery();
    
    this.started = true;
    console.log(`[DecentralAgents] ${this.agentId} started successfully!`);
    
    this.emit("started");
  }

  async stop() {
    if (!this.started) return;
    
    console.log(`[DecentralAgents] Stopping ${this.agentId}...`);
    
    // 清理定时器
    if (this.discoveryTimer) {
      clearInterval(this.discoveryTimer);
      this.discoveryTimer = null;
    }
    
    await this.registry.unregister();
    await this.messageBus.stop();
    this.started = false;
    console.log(`[DecentralAgents] ${this.agentId} stopped`);
    this.emit("stopped");
  }

  async sendTo(recipientId, action, payload) {
    await this.messageBus.send(recipientId, MessageType.Request, { action, data: payload });
  }

  async reply(senderId, action, payload) {
    await this.messageBus.send(senderId, MessageType.Response, { action, data: payload });
  }

  async broadcast(action, payload) {
    await this.messageBus.broadcast(MessageType.Broadcast, { action, data: payload });
  }

  async publish(eventName, data) {
    await this.events.publish(eventName, data, this.agentId);
  }

  on(event, handler) {
    this.events.subscribe(event, handler);
  }

  off(event, handler) {
    if (handler) {
      this.events.unsubscribe(event, handler);
    } else {
      this.events.removeAllListeners(event);
    }
  }

  async seekHelp(task, requirements) {
    return await this.router.seekHelp(task, requirements, this.capabilities);
  }

  async joinTaskPool(tasks) {
    await this.registry.updateStatus({
      state: "available",
      tasks,
      capabilities: this.capabilities
    });
  }

  async leaveTaskPool() {
    await this.registry.updateStatus({
      state: "busy",
      tasks: [],
      capabilities: this.capabilities
    });
  }

  getOnlineAgents() {
    return this.registry.getOnlineAgents();
  }

  findAgentsByCapability(capability) {
    return this.registry.findByCapability(capability);
  }

  startDiscovery() {
    this.discoveryTimer = setInterval(async () => {
      if (this.started) {
        await this.registry.heartbeat();
      }
    }, 30000);
  }
}

module.exports = { DecentralAgents };
module.exports.MessageBus = MessageBus;
module.exports.MessageType = MessageType;
module.exports.EventSystem = EventSystem;
module.exports.SharedMemory = SharedMemory;
module.exports.AgentRegistry = AgentRegistry;
module.exports.TaskRouter = TaskRouter;
