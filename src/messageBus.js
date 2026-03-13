/**
 * MessageBus - P2P 消息总线
 */

const { EventEmitter } = require('events');
const WebSocket = require('ws');
const { randomUUID } = require('crypto');

const MessageType = {
  Request: "request",
  Response: "response",
  Event: "event",
  Broadcast: "broadcast",
  Register: "register",
  Heartbeat: "heartbeat",
  Discovery: "discovery"
};

class MessageBus extends EventEmitter {
  constructor(config = {}) {
    super();
    this.agentId = config.agentId;
    this.port = config.port || 18790;
    this.peers = new Map();
    this.connections = new Map();
    this.networkMode = config.networkMode || "local";
    this.reconnectTimers = new Map();
    
    // 连接状态追踪
    this.connectionState = 'disconnected';
    
    // 离线消息队列
    this.offlineQueue = [];
    
    // 待确认消息
    this.pendingMessages = new Map();
    
    if (config.peers) {
      for (const peer of config.peers) {
        this.peers.set(peer.agentId, peer);
      }
    }
  }

  async start() {
    if (this.networkMode !== "local") {
      await this.startServer();
    }
    await this.connectToPeers();
    this.connectionState = 'connected';
    
    // 处理离线消息队列
    await this.processOfflineQueue();
    
    console.log(`[MessageBus] ${this.agentId} started on port ${this.port}`);
  }
  
  // 处理离线消息队列
  async processOfflineQueue() {
    if (this.offlineQueue.length > 0) {
      console.log(`[MessageBus] Processing ${this.offlineQueue.length} queued messages...`);
      const queue = [...this.offlineQueue];
      this.offlineQueue = [];
      
      for (const msg of queue) {
        try {
          await this.sendToPeer(msg.recipientId, msg.type, msg.payload);
        } catch (e) {
          console.error(`[MessageBus] Failed to send queued message:`, e);
        }
      }
    }
  }

  async stop() {
    // 清理所有连接
    for (const [agentId, peer] of this.connections) {
      if (peer.ws && peer.ws.readyState === WebSocket.OPEN) {
        peer.ws.close();
      }
    }
    this.connections.clear();
    
    // 清理重连定时器
    for (const timer of this.reconnectTimers.values()) {
      clearInterval(timer);
    }
    this.reconnectTimers.clear();
    
    // 关闭服务器
    if (this.wss) {
      return new Promise((resolve) => {
        this.wss.close(() => resolve());
      });
    }
  }

  async startServer() {
    return new Promise((resolve, reject) => {
      try {
        this.wss = new WebSocket.Server({ port: this.port });
        
        this.wss.on("error", (err) => {
          if (err.code === 'EADDRINUSE') {
            console.log(`[MessageBus] Port ${this.port} in use, trying ${this.port + 1}...`);
            this.port++;
            this.wss.close();
            this.wss = new WebSocket.Server({ port: this.port });
          } else {
            console.error("[MessageBus] Server error:", err.message);
          }
        });
        
        this.wss.on("connection", (ws, req) => {
          const address = req.socket.remoteAddress || "unknown";
          console.log(`[MessageBus] New connection from ${address}`);
          
          ws.on("message", (data) => {
            try {
              const msg = JSON.parse(data.toString());
              this.handleMessage(msg, ws, address);
            } catch (e) {
              console.error("[MessageBus] Failed to parse message:", e);
            }
          });
          
          ws.on("close", () => {
            for (const [agentId, peer] of this.connections) {
              if (peer.ws === ws) {
                this.connections.delete(agentId);
                console.log(`[MessageBus] Peer ${agentId} disconnected`);
                break;
              }
            }
          });
        });
        
        this.wss.on("listening", () => {
          console.log(`[MessageBus] Listening on port ${this.port}`);
          resolve();
        });
      } catch (e) {
        console.error("[MessageBus] Failed to start server:", e);
        reject(e);
      }
    });
  }

  async connectToPeers() {
    for (const [agentId, peer] of this.peers) {
      await this.connectToPeer(agentId, peer.address);
    }
  }

  async connectToPeer(agentId, address) {
    if (this.connections.has(agentId)) return;

    return new Promise((resolve) => {
      try {
        const ws = new WebSocket(`ws://${address}`);
        
        ws.on("open", () => {
          console.log(`[MessageBus] Connected to peer ${agentId} at ${address}`);
          this.connections.set(agentId, {
            agentId,
            ws,
            address,
            lastSeen: Date.now()
          });
          resolve();
        });
        
        ws.on("message", (data) => {
          try {
            const msg = JSON.parse(data.toString());
            this.handleMessage(msg, ws, address);
          } catch (e) {
            console.error("[MessageBus] Failed to parse message:", e);
          }
        });
        
        ws.on("close", () => {
          this.connections.delete(agentId);
          console.log(`[MessageBus] Disconnected from peer ${agentId}`);
          this.scheduleReconnect(agentId, address);
        });
        
        ws.on("error", (err) => {
          console.error(`[MessageBus] Error connecting to ${agentId}:`, err);
          this.scheduleReconnect(agentId, address);
          resolve();
        });
      } catch (e) {
        console.error(`[MessageBus] Failed to connect to ${agentId}:`, e);
        this.scheduleReconnect(agentId, address);
        resolve();
      }
    });
  }

  scheduleReconnect(agentId, address) {
    if (this.reconnectTimers.has(agentId)) return;
    
    const timer = setInterval(() => {
      console.log(`[MessageBus] Attempting to reconnect to ${agentId}...`);
      this.connectToPeer(agentId, address).then(() => {
        if (this.connections.has(agentId)) {
          clearInterval(timer);
          this.reconnectTimers.delete(agentId);
        }
      });
    }, 5000);
    
    this.reconnectTimers.set(agentId, timer);
  }

  handleMessage(msg, ws, address) {
    if (msg.senderId) {
      const peer = this.connections.get(msg.senderId);
      if (peer) peer.lastSeen = Date.now();
    }
    
    this.emit("message", msg);
    
    if (msg.type === MessageType.Register) {
      const agentId = msg.senderId;
      if (!this.connections.has(agentId)) {
        this.connections.set(agentId, {
          agentId,
          ws,
          address,
          lastSeen: Date.now(),
          capabilities: msg.payload.capabilities
        });
      }
    }
  }

  async send(recipientId, type, payload) {
    const msg = {
      id: randomUUID(),
      type,
      senderId: this.agentId,
      recipientId,
      payload,
      timestamp: Date.now()
    };
    
    // 尝试直接发送
    const sent = await this.sendToPeer(recipientId, type, payload, msg.id);
    
    if (!sent) {
      // 离线则加入队列
      console.log(`[MessageBus] ${recipientId} offline, queuing message`);
      this.offlineQueue.push({ recipientId, type, payload, msgId: msg.id });
    }
  }
  
  // 发送消息到 peer（内部方法）
  async sendToPeer(recipientId, type, payload, msgId = null) {
    const msg = {
      id: msgId || randomUUID(),
      type,
      senderId: this.agentId,
      recipientId,
      payload,
      timestamp: Date.now()
    };
    
    const peer = this.connections.get(recipientId);
    if (peer && peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(JSON.stringify(msg));
      return true;
    }
    
    // 尝试重连一次
    const configuredPeer = this.peers.get(recipientId);
    if (configuredPeer) {
      await this.connectToPeer(recipientId, configuredPeer.address);
      const retryPeer = this.connections.get(recipientId);
      if (retryPeer && retryPeer.ws.readyState === WebSocket.OPEN) {
        retryPeer.ws.send(JSON.stringify(msg));
        return true;
      }
    }
    
    return false;
  }

  async broadcast(type, payload) {
    const msg = {
      id: randomUUID(),
      type,
      senderId: this.agentId,
      payload,
      timestamp: Date.now()
    };
    
    const data = JSON.stringify(msg);
    
    for (const [agentId, peer] of this.connections) {
      if (peer.ws.readyState === WebSocket.OPEN) {
        peer.ws.send(data);
      }
    }
  }

  async register(capabilities) {
    await this.broadcast(MessageType.Register, {
      agentId: this.agentId,
      capabilities: capabilities || [],
      port: this.port
    });
  }

  async heartbeat() {
    await this.broadcast(MessageType.Heartbeat, {
      agentId: this.agentId,
      timestamp: Date.now()
    });
  }

  getConnectedPeers() {
    return Array.from(this.connections.keys());
  }
}

module.exports = { MessageBus, MessageType };
