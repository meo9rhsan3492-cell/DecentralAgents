# DecentralAgents - 去中心化多 Agent 协作系统

## 核心概念

**DecentralAgents** 是一个去中心化的多 Agent 协作框架，特点是：

1. **P2P 消息通信** - Agent 之间直接对话，不需要中心服务器
2. **事件驱动** - 通过事件触发协作，而不是心跳轮询
3. **共享知识库** - 所有 Agent 共享上下文和记忆
4. **自主协作** - Agent 自己决定要不要帮忙，而不是被调度

## 架构设计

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
│              │   (WebSocket/P2P)   │                      │
│              └───────────┬───────────┘                      │
│                          ▼                                  │
│              ┌───────────────────────┐                      │
│              │   Shared Knowledge   │                      │
│              │   (Vector DB)       │                      │
│              └───────────────────────┘                      │
└─────────────────────────────────────────────────────────────┘
```

## 核心组件

### 1. 消息总线 (MessageBus)

- Agent 之间直接发送消息
- 支持 pub/sub 模式
- 可选：本地模式（同一机器）或远程模式（WebSocket）

### 2. 事件系统 (EventSystem)

```typescript
// 发布事件
await publish("task_completed", {
  agentId: "agent-a",
  result: "...",
  capabilities: ["frontend", "react"]
});

// 订阅事件
on("task_completed", async (event) => {
  if (event.capabilities.includes("backend")) {
    // 触发后续任务
  }
});
```

### 3. 共享知识库 (SharedMemory)

- 所有 Agent 共享的上下文
- 向量存储，支持语义搜索
- 每个 Agent 可以读取和写入

### 4. Agent 注册表 (AgentRegistry)

- 发现可用的 Agent
- 记录每个 Agent 的能力
- 健康检查

### 5. 任务路由器 (TaskRouter)

- LLM 自主决定任务分配
- 不预设流程，让 Agent 自己协商

## 协作模式

### 模式 1：直接请求

```typescript
// Agent A 直接请求 Agent B
await sendTo("agent-b", "help_me", {
  task: "帮我写一个 API",
  context: "..."
});
```

### 模式 2：广播

```typescript
// 广播给所有 Agent，看谁想接
await broadcast("looking_for_help", {
  task: "需要一个懂 Python 的 Agent",
  deadline: "2024-01-01"
});
```

### 模式 3：事件触发

```typescript
// 完成后自动触发下游
await emit("artifact_created", {
  type: "api_spec",
  content: "...",
  needsReview: true
});
```

### 模式 4：协作池

```typescript
// 加入任务池，让空闲 Agent 主动领取
await joinTaskPool({
  tasks: ["task1", "task2", "task3"],
  myCapabilities: ["frontend", "react"]
});
```

## 与 OpenClaw 集成

OpenClaw Gateway 作为通信层：

```typescript
// 在 OpenClaw 中使用
skill: decentral-agents

# 配置
agents:
  - id: agent-a
    device: 192.168.1.100:18789
    capabilities: [frontend, react, typescript]
  
  - id: agent-b  
    device: 192.168.1.101:18789
    capabilities: [backend, python, database]
```

## 使用示例

### 场景：开发一个 Web 应用

1. **Agent A (前端)** 收到需求
2. **Agent A** 发布事件：`need_backend_api`
3. **Agent B (后端)** 收到事件，主动响应
4. **Agent A 和 B** 直接协作，共享知识库
5. **Agent B** 完成 API，发布 `api_ready`
6. **Agent A** 收到事件，继续开发前端

整个过程：
- 没有中心服务器调度
- Agent 自主决定要不要帮忙
- 直接对话，延迟最低

## 部署方式

### 本地模式（推荐开发测试）
- 所有 Agent 同一台机器
- 通过内存消息总线通信

### 局域网模式
- 多台设备同一网络
- 通过 WebSocket 发现彼此
- mDNS 自动发现

### 云模式
- 需要公网 IP 或内网穿透
- 支持远程协作

## 文件结构

```
decentral-agents/
├── SKILL.md
├── src/
│   ├── index.ts          # 入口
│   ├── messageBus.ts     # 消息总线
│   ├── eventSystem.ts    # 事件系统
│   ├── sharedMemory.ts   # 共享知识库
│   ├── agentRegistry.ts  # Agent 注册
│   ├── taskRouter.ts     # 任务路由
│   └── openclaw.ts      # OpenClaw 集成
├── examples/
│   └── collaboration.ts  # 使用示例
└── tests/
    └── basic.test.ts
```

## 未来功能

- [ ] 多语言支持
- [ ] 任务优先级队列
- [ ] 成本跟踪
- [ ] 可视化dashboard
- [ ] 权限控制系统

---

**核心理念**：让 Agent 像人一样协作，而不是像机器一样被调度。
