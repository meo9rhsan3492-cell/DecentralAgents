/**
 * EventSystem - 事件驱动的协作系统
 */

const { EventEmitter } = require('events');
const { MessageBus, MessageType } = require('./messageBus.js');

class EventSystem extends EventEmitter {
  constructor(messageBus) {
    super();
    this.messageBus = messageBus;
    this.subscriptions = new Map();
    this.localHandlers = new Map();

    this.messageBus.on("message", (msg) => {
      if (msg.type === MessageType.Event) {
        this.handleNetworkEvent(msg);
      }
    });
  }

  async publish(eventName, data, senderId, options = {}) {
    const event = {
      name: eventName,
      data,
      senderId,
      timestamp: Date.now(),
      correlationId: options.correlationId,
      tags: options.tags
    };
    
    await this.handleLocalEvent(event);
    
    await this.messageBus.broadcast(MessageType.Event, {
      event: eventName,
      data,
      tags: options.tags,
      correlationId: options.correlationId
    });
  }

  subscribe(event, handler, filter) {
    if (!this.localHandlers.has(event)) {
      this.localHandlers.set(event, new Set());
    }
    this.localHandlers.get(event).add(handler);
    
    if (!this.subscriptions.has(event)) {
      this.subscriptions.set(event, new Set());
    }
    this.subscriptions.get(event).add({ event, handler, filter });
  }

  unsubscribe(event, handler) {
    if (handler) {
      this.localHandlers.get(event)?.delete(handler);
      const subs = this.subscriptions.get(event);
      if (subs) {
        const arr = Array.from(subs);
        const idx = arr.findIndex(s => s.handler === handler);
        if (idx >= 0) {
          arr.splice(idx, 1);
          this.subscriptions.set(event, new Set(arr));
        }
      }
    } else {
      this.localHandlers.delete(event);
      this.subscriptions.delete(event);
    }
  }

  async handleLocalEvent(event) {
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

  handleNetworkEvent(msg) {
    const eventName = msg.payload.event;
    const data = msg.payload.data;
    const senderId = msg.senderId;
    
    const handlers = this.localHandlers.get(eventName);
    if (!handlers) return;
    
    const subs = this.subscriptions.get(eventName);
    
    for (const handler of handlers) {
      // 查找对应的订阅过滤条件
      let shouldRun = true;
      if (subs) {
        const subsArray = Array.from(subs);
        const sub = subsArray.find(s => s.handler === handler);
        
        if (sub?.filter) {
          if (sub.filter.senderId && sub.filter.senderId !== senderId) {
            shouldRun = false;
          }
        }
      }
      
      if (shouldRun) {
        (async () => {
          try {
            await handler(data, senderId, msg.payload);
          } catch (e) {
            console.error(`[EventSystem] Handler error for ${eventName}:`, e);
          }
        })();
      }
    }
  }

  waitFor(eventName, timeout) {
    return new Promise((resolve, reject) => {
      const handler = (data, senderId) => {
        this.unsubscribe(eventName, handler);
        resolve({ data, senderId });
      };
      
      this.subscribe(eventName, handler);
      
      if (timeout) {
        setTimeout(() => {
          this.unsubscribe(eventName, handler);
          reject(new Error(`Timeout waiting for event: ${eventName}`));
        }, timeout);
      }
    });
  }

  once(event, handler) {
    const wrappedHandler = async (data, senderId) => {
      this.unsubscribe(event, wrappedHandler);
      await handler(data, senderId);
    };
    this.subscribe(event, wrappedHandler);
  }

  getStats() {
    return {
      eventTypes: this.localHandlers.size,
      totalSubscriptions: Array.from(this.subscriptions.values()).reduce((sum, set) => sum + set.size, 0)
    };
  }
}

module.exports = { EventSystem };
