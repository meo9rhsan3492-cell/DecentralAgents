/**
 * AgentRegistry - Agent 注册与发现
 */

const { EventEmitter } = require('events');
const { MessageBus, MessageType } = require('./messageBus.js');

class AgentRegistry extends EventEmitter {
  constructor(messageBus, config = {}) {
    super();
    this.messageBus = messageBus;
    this.config = { capabilities: [], name: config.agentId, ...config };
    this.agents = new Map();
    this.myStatus = { state: "online", capabilities: [] };
    
    this.setupListeners();
  }

  setupListeners() {
    this.messageBus.on("message", (msg) => {
      if (msg.type === MessageType.Register) {
        this.handleRegister(msg);
      } else if (msg.type === MessageType.Heartbeat) {
        this.handleHeartbeat(msg);
      }
    });
  }

  async register() {
    this.myStatus = { state: "online", capabilities: this.config.capabilities || [] };
    
    // 使用 broadcast 而不是 send
    await this.messageBus.broadcast(MessageType.Register, {
      agentId: this.config.agentId,
      name: this.config.name,
      capabilities: this.config.capabilities
    });
    
    console.log(`[AgentRegistry] Registered ${this.config.agentId}`);
  }

  async unregister() {
    this.myStatus = { state: "offline", capabilities: [] };
    
    // 使用 broadcast 而不是 send
    await this.messageBus.broadcast(MessageType.Register, {
      agentId: this.config.agentId,
      status: "offline"
    });
  }

  async heartbeat() {
    await this.messageBus.heartbeat();
  }

  async updateStatus(status) {
    this.myStatus = { ...this.myStatus, ...status };
    
    // 使用 broadcast 而不是 send
    await this.messageBus.broadcast(MessageType.Register, {
      agentId: this.config.agentId,
      status: this.myStatus
    });
  }

  handleRegister(msg) {
    const { agentId, name, capabilities, status } = msg.payload;
    
    if (agentId === this.config.agentId) return;
    
    const agent = {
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

  handleHeartbeat(msg) {
    const { agentId } = msg.payload;
    
    const agent = this.agents.get(agentId);
    if (agent) {
      agent.lastSeen = Date.now();
      agent.status.lastSeen = Date.now();
    }
  }

  getOnlineAgents() {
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

  getAgent(agentId) {
    return this.agents.get(agentId) || null;
  }

  findByCapability(capability) {
    return Array.from(this.agents.values())
      .filter(agent => 
        agent.capabilities.includes(capability) ||
        agent.capabilities.some(c => c.toLowerCase().includes(capability.toLowerCase()))
      );
  }

  findByStatus(status) {
    return Array.from(this.agents.values())
      .filter(agent => agent.status.state === status);
  }

  getAvailableAgents() {
    return Array.from(this.agents.values())
      .filter(agent => agent.status.state === "available" || agent.status.state === "online");
  }

  getCount() {
    return this.agents.size;
  }

  getAllAgents() {
    return Array.from(this.agents.values());
  }
}

module.exports = { AgentRegistry };
