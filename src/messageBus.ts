/**
 * MessageBus - P2P 消息总线
 * 
 * 支持本地和局域网模式的点对点通信
 */

import { EventEmitter } from "events";
import { WebSocket, WebSocketServer } from "ws";
import { randomUUID } from "crypto";

export enum MessageType {
  /** 请求 */
  Request = "request",
  /** 响应 */
  Response = "response",
  /** 事件 */
  Event = "event",
  /** 广播 */
  Broadcast = "broadcast",
  /** 注册 */
  Register = "register",
  /** 心跳 */
  Heartbeat = "heartbeat",
  /** 发现 */
  Discovery = "discovery"
}

export interface MessagePayload {
  action?: string;
  event?: string;
  data?: any;
  [key: string]: any;
}

export interface Message {
  id: string;
  type: MessageType;
  senderId: string;
  recipientId?: string;
  payload: MessagePayload;
  timestamp: number;
  correlationId?: string;
}

export interface PeerConfig {
  agentId: string;
  address: string;
  capabilities?: string[];
}

export interface MessageBusConfig {
  agentId: string;
  port?: number;
  peers?: PeerConfig[];
  networkMode?: "local" | "lan" | "cloud";
}

interface ConnectedPeer {
  agentId: string;
  ws: WebSocket;
  address: string;
  lastSeen: number;
  capabilities?: string[];
}

export class MessageBus extends EventEmitter {
  private agentId: string;
  private port: number;
  private peers: Map<string, PeerConfig> = new Map();
  private connections: Map<string, ConnectedPeer> = new Map();
  private wss?: WebSocketServer;
  private networkMode: "local" | "lan" | "cloud";
  private reconnectTimers: Map<string, NodeJS.Timeout> = new Map();

  constructor(config: MessageBusConfig) {
    super();
    this.agentId = config.agentId;
    this.port = config.port || 18790;
    this.networkMode = config.networkMode || "local";
    
    // 添加配置的 peers
    if (config.peers) {
      for (const peer of config.peers) {
        this.peers.set(peer.agentId, peer);
      }
    }
  }

  /**
   * 启动消息总线
   */
  async start(): Promise<void> {
    if (this.networkMode !== "local") {
      await this.startServer();
    }
    
    // 连接所有配置的 peers
    await this.connectToPeers();
    
    console.log(`[MessageBus] ${this.agentId} started on port ${this.port}`);
  }

  /**
   * 停止消息总线
   */
  async stop(): Promise<void> {
    // 关闭所有连接
    for (const [agentId, peer] of this.connections) {
      peer.ws.close();
    }
    this.connections.clear();
    
    // 停止重连
    for (const timer of this.reconnectTimers.values()) {
      clearInterval(timer);
    }
    this.reconnectTimers.clear();
    
    // 关闭服务器
    if (this.wss) {
      return new Promise((resolve) => {
        this.wss!.close(() => {
          console.log("[MessageBus] Server closed");
          resolve();
        });
      });
    }
  }

  /**
   * 启动 WebSocket 服务器
   */
  private async startServer(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.wss = new WebSocketServer({ port: this.port });
        
        this.wss.on("connection", (ws, req) => {
          const address = req.socket.remoteAddress || "unknown";
          console.log(`[MessageBus] New connection from ${address}`);
          
          // 处理消息
          ws.on("message", (data) => {
            try {
              const msg = JSON.parse(data.toString()) as Message;
              this.handleMessage(msg, ws, address);
            } catch (e) {
              console.error("[MessageBus] Failed to parse message:", e);
            }
          });
          
          ws.on("close", () => {
            // 移除断开连接的 peer
            for (const [agentId, peer] of this.connections) {
              if (peer.ws === ws) {
                this.connections.delete(agentId);
                console.log(`[MessageBus] Peer ${agentId} disconnected`);
                break;
              }
            }
          });
          
          ws.on("error", (err) => {
            console.error("[MessageBus] WebSocket error:", err);
          });
        });
        
        this.wss.on("error", (err) => {
          console.error("[MessageBus] Server error:", err);
        });
        
        this.wss.on("listening", () => {
          console.log(`[MessageBus] Listening on port ${this.port}`);
          resolve();
        });
      } catch (e) {
        reject(e);
      }
    });
  }

  /**
   * 连接到配置的 peers
   */
  private async connectToPeers(): Promise<void> {
    for (const [agentId, peer] of this.peers) {
      await this.connectToPeer(agentId, peer.address);
    }
  }

  /**
   * 连接到单个 peer
   */
  private async connectToPeer(agentId: string, address: string): Promise<void> {
    // 如果已经连接，跳过
    if (this.connections.has(agentId)) {
      return;
    }
    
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
            const msg = JSON.parse(data.toString()) as Message;
            this.handleMessage(msg, ws, address);
          } catch (e) {
            console.error("[MessageBus] Failed to parse message:", e);
          }
        });
        
        ws.on("close", () => {
          this.connections.delete(agentId);
          console.log(`[MessageBus] Disconnected from peer ${agentId}`);
          
          // 自动重连
          this.scheduleReconnect(agentId, address);
        });
        
        ws.on("error", (err) => {
          console.error(`[MessageBus] Error connecting to ${agentId}:`, err);
          this.scheduleReconnect(agentId, address);
          resolve(); // 不阻塞
        });
      } catch (e) {
        console.error(`[MessageBus] Failed to connect to ${agentId}:`, e);
        this.scheduleReconnect(agentId, address);
        resolve();
      }
    });
  }

  /**
   * 安排重连
   */
  private scheduleReconnect(agentId: string, address: string): void {
    if (this.reconnectTimers.has(agentId)) {
      return;
    }
    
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

  /**
   * 处理收到的消息
   */
  private handleMessage(msg: Message, ws: WebSocket, address: string): void {
    // 更新 lastSeen
    if (msg.senderId) {
      const peer = this.connections.get(msg.senderId);
      if (peer) {
        peer.lastSeen = Date.now();
      }
    }
    
    // 转发消息
    this.emit("message", msg);
    
    // 如果是注册消息，记录连接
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

  /**
   * 发送消息给指定 Agent
   */
  async send(recipientId: string, type: MessageType, payload: MessagePayload): Promise<void> {
    const msg: Message = {
      id: randomUUID(),
      type,
      senderId: this.agentId,
      recipientId,
      payload,
      timestamp: Date.now()
    };
    
    // 发送给连接中的 peer
    const peer = this.connections.get(recipientId);
    if (peer && peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(JSON.stringify(msg));
      return;
    }
    
    // 尝试直接连接
    const configuredPeer = this.peers.get(recipientId);
    if (configuredPeer) {
      await this.connectToPeer(recipientId, configuredPeer.address);
      const retryPeer = this.connections.get(recipientId);
      if (retryPeer && retryPeer.ws.readyState === WebSocket.OPEN) {
        retryPeer.ws.send(JSON.stringify(msg));
        return;
      }
    }
    
    // 发送失败
    console.warn(`[MessageBus] Failed to send message to ${recipientId}: not connected`);
  }

  /**
   * 广播消息给所有已连接的 peers
   */
  async broadcast(type: MessageType, payload: MessagePayload): Promise<void> {
    const msg: Message = {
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

  /**
   * 发送注册消息
   */
  async register(capabilities?: string[]): Promise<void> {
    await this.broadcast(MessageType.Register, {
      agentId: this.agentId,
      capabilities: capabilities || [],
      port: this.port
    });
  }

  /**
   * 发送心跳
   */
  async heartbeat(): Promise<void> {
    await this.broadcast(MessageType.Heartbeat, {
      agentId: this.agentId,
      timestamp: Date.now()
    });
  }

  /**
   * 获取所有已连接的 peer ID
   */
  getConnectedPeers(): string[] {
    return Array.from(this.connections.keys());
  }
}
