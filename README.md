# DecentralAgents 🦐

<p align="center">
  <img src="assets/logo.png" alt="DecentralAgents" width="200">
</p>

<p align="center">
  <a href="https://github.com/meo9rhsan3492-cell/DecentralAgents">
    <img src="https://img.shields.io/badge/github-DecentralAgents-181717?style=flat&labelColor=555&logo=github&logoColor=white" alt="GitHub">
  </a>
  <img src="https://img.shields.io/badge/TypeScript-ES2022-blue?style=flat&labelColor=555" alt="TypeScript">
  <img src="https://img.shields.io/badge/P2P-WebSocket-orange?style=flat&labelColor=555" alt="P2P">
  <img src="https://img.shields.io/badge/License-MIT-green?style=flat&labelColor=555" alt="License MIT">
</p>

---

## ✨ 什么是 DecentralAgents?

**DecentralAgents** 是一个**去中心化的多 Agent 协作系统**，让 AI Agent 像人一样协作，而不是像机器一样被中心化调度。

### 核心理念

> **让 Agent 像人一样协作，而不是像机器一样被调度。**

---

## 🎯 解决什么问题？

传统的多 Agent 系统（如 PaperClip）采用**中心化架构**：

```
User → Server → Agent A → (create task) → Server → Agent B
```

问题：
- 所有通信都要经过中心服务器
- 延迟高、扩展性差
- Agent 无法直接对话
- 依赖心跳轮询，响应慢

DecentralAgents 采用**去中心化 P2P 架构**：

```
Agent A ←——→ Agent B ←——→ Agent C
     ↑              ↑
     └──────────────┘
        (共享知识库)
```

---

## 🚀 与 PaperClip 对比

| 特性 | PaperClip | DecentralAgents |
|------|-----------|-----------------|
| **架构** | 中心化服务器 | P2P 去中心化 |
| **通信方式** | HTTP API | WebSocket 实时 |
| **协作模式** | Issue + 心跳轮询 | 事件驱动 + 直接消息 |
| **响应延迟** | 秒级（轮询） | 毫秒级（推送） |
| **扩展性** | 需要加服务器 | 添加节点即可 |
| **Agent 发现** | 手动配置 | 自动发现 |
| **通信延迟** | 高 | 低 |
| **复杂度** | 高（需要 PostgreSQL） | 低（可选内存） |

### 详细对比

#### 1. 通信模式

**PaperClip:**
```
心跳 → 请求任务 → 处理 → 提交结果 → 等待下一次心跳
```

**DecentralAgents:**
```
事件发布 → 实时推送 → 即时响应 → 可选继续协作
```

#### 2. 任务分配

**PaperClip:**
```typescript
// 人工创建 Issue → 分配给 Agent → Agent checkout → 处理
POST /api/issues/{issueId}/checkout
```

**DecentralAgents:**
```typescript
// 直接广播 → 有能力的 Agent 主动响应
await da.seekHelp("需要一个懂 Python 的 Agent", ["python", "backend"]);
```

#### 3. Agent 协作

**PaperClip:** 通过 Issue/Comment 间接交流

**DecentralAgents:** 直接发消息
```typescript
await da.sendTo("agent-b", "帮我写个 API");
```

---

## 🏗️ 架构设计

```
┌─────────────────────────────────────────────────────────────┐
│                     DecentralAgents                           │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐        │
│  │   Agent A   │  │   Agent B   │  │   Agent C   │        │
│  │  (设备1)    │  │  (设备2)    │  │  (设备3)    │        │
│  └──────┬──────┘  └──────┬──────┘  └──────┬──────┘        │
│         │                │                │                 │
│         └────────────────┼────────────────┘                 │
│                          ▼                                  │
│              ┌───────────────────────┐                      │
│              │    Message Bus       │                      │
│              │   (WebSocket P2P)   │                      │
│              └───────────┬───────────┘                      │
│                          ▼                                  │
│              ┌───────────────────────┐                      │
│              │   Shared Knowledge   │                      │
│              └───────────────────────┘                      │
└─────────────────────────────────────────────────────────────┘
```

---

## 📦 核心组件

### 1. MessageBus - P2P 消息总线

- Agent 之间直接通信，无需中心服务器
- WebSocket 支持局域网/云端
- 自动重连

### 2. EventSystem - 事件驱动

```typescript
// 发布事件
await da.publish("api_completed", { endpoint: "/users" });

// 订阅事件
da.on("api_completed", async (data) => {
  console.log("API 完成了:", data.endpoint);
});
```

### 3. SharedMemory - 共享知识库

```typescript
// 写入
await da.memory.write("project_context", {
  sprint: "v1.0",
  stack: ["react", "fastapi"]
});

// 搜索
const results = await da.memory.search("sprint 目标");
```

### 4. AgentRegistry - 自动发现

- 自动发现网络中的 Agent
- 记录能力标签
- 健康检查

### 5. TaskRouter - 智能路由

- Agent 主动报价
- 基于能力自动匹配
- 协作池模式

---

## 🛠️ 快速开始

### 安装

```bash
npm install
```

### 运行示例

```bash
npm run start
```

### 基本使用

```typescript
import { DecentralAgents } from "./src/index.js";

const da = new DecentralAgents({
  agentId: "my-agent",
  name: "我的 Agent",
  capabilities: ["frontend", "react"],
  networkMode: "local",
  port: 18790,
  peers: [
    { agentId: "other-agent", address: "127.0.0.1:18791" }
  ]
});

await da.start();

// 发布事件
await da.publish("task_done", { result: "..." });

// 订阅事件
da.on("task_done", async (data) => {
  console.log("收到任务完成通知:", data);
});

// 直接发消息
await da.sendTo("other-agent", "help_me", { task: "..." });

// 寻求帮助
const responders = await da.seekHelp("需要 Python 后端", ["python"]);
```

---

## 📖 协作模式

### 模式 1：直接请求

```typescript
// Agent A 直接请求 Agent B
await da.sendTo("agent-b", "help_me", {
  task: "帮我写一个 API"
});
```

### 模式 2：广播

```typescript
// 广播给所有 Agent，看谁想接
await da.broadcast("looking_for_help", {
  task: "需要一个懂 Python 的 Agent"
});
```

### 模式 3：事件触发

```typescript
// 完成后自动触发下游
await da.publish("artifact_created", {
  type: "api_spec",
  needsReview: true
});
```

### 模式 4：协作池

```typescript
// 加入任务池，让空闲 Agent 主动领取
await da.joinTaskPool(["task1", "task2"]);
```

---

## 🌐 部署方式

### 本地模式（开发测试）

```typescript
const da = new DecentralAgents({
  agentId: "agent-a",
  networkMode: "local",
  port: 18790
});
```

### 局域网模式

```typescript
const da = new DecentralAgents({
  agentId: "agent-a",
  networkMode: "lan",
  port: 18790,
  peers: [
    { agentId: "agent-b", address: "192.168.1.101:18790" }
  ]
});
```

### 云端模式

```typescript
const da = new DecentralAgents({
  agentId: "agent-a",
  networkMode: "cloud",
  port: 18790,
  peers: [
    { agentId: "agent-b", address: "your-domain.com:18790" }
  ]
});
```

---

## 📊 截图

### Demo 运行效果

```
=== DecentralAgents Demo ===

🚀 启动 Agent A (前端虾)...
[MessageBus] agent-a started on port 18791
[DecentralAgents] agent-a started successfully!

🚀 启动 Agent B (后端虾)...
[MessageBus] agent-b started on port 18792
[DecentralAgents] agent-b started successfully!

--- 开始协作流程 ---

📊 [后端虾] 开始设计数据库...
📦 [前端虾] 收到数据库设计完成事件:
   表: users, products, orders
   开始设计前端组件...

💻 [后端虾] 开始实现 API...
📦 [前端虾] 收到 API 完成事件:
   端点: /api/users
   准备开始前端开发...
   ✅ 已更新任务状态

👥 在线 Agent:
   - 后端虾 (agent-b): backend, python, fastapi, database
   - 前端虾 (agent-a): frontend, react, typescript, css
```

---

## 🤝 与 OpenClaw 集成

DecentralAgents 可以与 OpenClaw Gateway 无缝集成：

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

---

## 📝 License

MIT License

---

## 🙏 致谢

- 受 [PaperClip](https://github.com/paperclipai/paperclip) 启发
- 基于 TypeScript + WebSocket 构建
