/**
 * EventSystem - 事件驱动的协作系统
 * 
 * 基于发布/订阅模式，支持：
 * - 事件发布与订阅
 * - 事件转发给网络中的其他 Agent
 * - 事件过滤和响应
 */

import { EventEmitter } from "events";
import { MessageBus, MessageType } from "./messageBus.js";

export interface EventSubscription {
  event: string;
  handler: EventHandler;
  filter?: EventFilter;
}

export type EventHandler = (data: any, senderId: string, originalEvent?: any) => void | Promise<void>;

export interface EventFilter {
  senderId?: string;
  capabilities?: string[];
  tags?: string[];
}

export interface Event {
  name: string;
  data: any;
  senderId: string;
  timestamp: number;
  correlationId?: string;
  tags?: string[];
}

export class EventSystem extends EventEmitter {
  private messageBus: MessageBus;
  private subscriptions: Map<string, Set<EventSubscription>> = new Map();
  private localHandlers: Map<string, Set<EventHandler>> = new Map();

  constructor(messageBus: MessageBus) {
    super();
    this.messageBus = messageBus;
    
    // 监听网络消息
    this.messageBus.on("message", (msg: any) => {
      if (msg.type === MessageType.Event) {
        this.handleNetworkEvent(msg);
      }
    });
  }

  /**
   * 发布事件到本地和网络
   */
  async publish(eventName: string, data: any, senderId: string, options?: {
    tags?: string[];
    correlationId?: string;
  }): Promise<void> {
    const event: Event = {
      name: eventName,
      data,
      senderId,
      timestamp: Date.now(),
      correlationId: options?.correlationId,
      tags: options?.tags
    };
    
    // 先本地处理
    await this.handleLocalEvent(event);
    
    // 再广播到网络
    await this.messageBus.broadcast(MessageType.Event, {
      event: eventName,
      data,
      tags: options?.tags,
      correlationId: options?.correlationId
    });
  }

  /**
   * 订阅事件
   */
  on(event: string, handler: EventHandler, filter?: EventFilter): void {
    if (!this.localHandlers.has(event)) {
      this.localHandlers.set(event, new Set());
    }
    this.localHandlers.get(event)!.add(handler);
    
    // 也保存完整订阅信息（用于网络事件过滤）
    if (!this.subscriptions.has(event)) {
      this.subscriptions.set(event, new Set());
    }
    this.subscriptions.get(event)!.add({ event, handler, filter });
    
    // 订阅网络广播
    this.subscribeToNetwork(event);
  }

  /**
   * 取消订阅
   */
  off(event: string, handler?: EventHandler): void {
    if (handler) {
      this.localHandlers.get(event)?.delete(handler);
      const subs = this.subscriptions.get(event);
      if (subs) {
        for (const sub of subs) {
          if (sub.handler === handler) {
            subs.delete(sub);
            break;
          }
        }
      }
    } else {
      this.localHandlers.delete(event);
      this.subscriptions.delete(event);
    }
  }

  /**
   * 只订阅本地事件（不转发到网络）
   */
  onLocal(event: string, handler: EventHandler): void {
    if (!this.localHandlers.has(event)) {
      this.localHandlers.set(event, new Set());
    }
    this.localHandlers.get(event)!.add(handler);
  }

  /**
   * 处理本地事件
   */
  private async handleLocalEvent(event: Event): Promise<void> {
    const handlers = this.localHandlers.get(event.name);
    if (!handlers) return;
    
    for (const handler of handlers) {
      try {
        await handler(event.data, event.senderId, event);
      } catch (e) {
        console.error(`[EventSystem] Handler error for ${event.name}:`, e);
      }
    }
  }

  /**
   * 处理网络事件
   */
  private handleNetworkEvent(msg: any): void {
    const eventName = msg.payload.event;
    const data = msg.payload.data;
    const senderId = msg.senderId;
    
    // 检查是否有本地订阅
    const handlers = this.localHandlers.get(eventName);
    if (!handlers) return;
    
    // 检查过滤条件
    const subs = this.subscriptions.get(eventName);
    
    for (const handler of handlers) {
      // 查找对应的订阅过滤条件
      const sub = subs?.find(s => s.handler === handler);
      
      // 应用过滤器
      if (sub?.filter) {
        if (sub.filter.senderId && sub.filter.senderId !== senderId) {
          continue;
        }
      }
      
      // 执行处理
      (async () => {
        try {
          await handler(data, senderId, msg.payload);
        } catch (e) {
          console.error(`[EventSystem] Handler error for ${eventName}:`, e);
        }
      })();
    }
  }

  /**
   * 订阅网络广播
   */
  private subscribeToNetwork(event: string): void {
    // MessageBus 已经广播所有消息
    // 这里只需要确保本地有对应的处理器
  }

  /**
   * 创建事件响应器（等待特定事件后执行）
   */
  waitFor(eventName: string, timeout?: number): Promise<{ data: any; senderId: string }> {
    return new Promise((resolve, reject) => {
      const handler = (data: any, senderId: string) => {
        this.off(eventName, handler);
        resolve({ data, senderId });
      };
      
      this.on(eventName, handler);
      
      if (timeout) {
        setTimeout(() => {
          this.off(eventName, handler);
          reject(new Error(`Timeout waiting for event: ${eventName}`));
        }, timeout);
      }
    });
  }

  /**
   * 创建一次性订阅
   */
  once(event: string, handler: EventHandler): void {
    const wrappedHandler = async (data: any, senderId: string) => {
      this.off(event, wrappedHandler);
      await handler(data, senderId);
    };
    this.on(event, wrappedHandler);
  }

  /**
   * 获取事件统计
   */
  getStats(): { eventTypes: number; totalSubscriptions: number } {
    return {
      eventTypes: this.localHandlers.size,
      totalSubscriptions: Array.from(this.subscriptions.values()).reduce((sum, set) => sum + set.size, 0)
    };
  }
}
