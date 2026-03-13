# DecentralAgents Skill

去中心化多 Agent 协作系统 - 让 Agent 像人一样协作

## 功能

- **P2P 消息通信** - Agent 之间直接对话，无需中心服务器
- **事件驱动** - 通过事件触发协作，而不是心跳轮询
- **共享知识库** - 所有 Agent 共享上下文
- **智能任务路由** - LLM 自主决定任务分配

## 使用方法

### 1. 初始化

```typescript
import { DecentralAgents } from "./src/index";

const da = new DecentralAgents({
  agentId: "my-agent",
  capabilities: ["frontend", "react"],
  network: "local" // local | lan | cloud
});

await da.start();
```

### 2. 发送消息给另一个 Agent

```typescript
await da.sendTo("agent-b", "help_me", {
  task: "帮我写一个用户API",
  context: "需要用 Python + FastAPI"
});
```

### 3. 订阅事件

```typescript
da.on("need_backend_api", async (event) => {
  if (event.senderId !== "my-agent") {
    await da.reply(event.senderId, "我可以帮你！");
  }
});
```

### 4. 发布事件

```typescript
await da.publish("api_completed", {
  endpoint: "/users",
  data: {...}
});
```

### 5. 共享知识

```typescript
// 写入
await da.memory.write("project_context", {
  currentSprint: "v1.0",
  techStack: ["react", "fastapi"]
});

// 读取
const context = await da.memory.search("sprint目标是什么");
```

## 配置

在 `config.json` 中配置：

```json
{
  "agentId": "my-agent",
  "capabilities": ["frontend", "backend", "devops"],
  "network": {
    "mode": "lan",
    "port": 18790,
    "discovery": true
  },
  "peers": [
    {
      "agentId": "agent-b",
      "address": "192.168.1.101:18790"
    }
  ]
}
```

## 与 OpenClaw 集成

```yaml
# OpenClaw 配置
skill: decentral-agents
agents:
  - name: 前端虾
    capabilities: [react, typescript]
    device: 192.168.1.100:18789
    
  - name: 后端虾  
    capabilities: [python, database]
    device: 192.168.1.101:18789
```

## 协作模式

### 模式 1：直接请求
Agent A 直接请求 Agent B 帮助

### 模式 2：广播
向所有 Agent 广播，看谁想接任务

### 模式 3：事件触发
完成后自动触发下游 Agent

### 模式 4：协作池
任务放到池子里，让空闲 Agent 主动领取

## 命令

```bash
# 启动
npm run start

# 测试
npm run test

# 构建
npm run build
```
