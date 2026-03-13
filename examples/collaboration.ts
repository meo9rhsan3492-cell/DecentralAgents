/**
 * DecentralAgents 使用示例
 * 
 * 这个示例展示如何创建一个去中心化的多 Agent 协作系统
 */

import { DecentralAgents } from "./src/index.js";

// 示例场景：开发一个 Web 应用
// - Agent A: 前端专家
// - Agent B: 后端专家

async function main() {
  console.log("=== DecentralAgents Demo ===\n");

  // 创建 Agent A (前端)
  const agentA = new DecentralAgents({
    agentId: "agent-a",
    name: "前端虾",
    capabilities: ["frontend", "react", "typescript", "css"],
    networkMode: "local",
    port: 18791
  });

  // 创建 Agent B (后端)
  const agentB = new DecentralAgents({
    agentId: "agent-b",
    name: "后端虾",
    capabilities: ["backend", "python", "fastapi", "database"],
    networkMode: "local", 
    port: 18792,
    peers: [
      { agentId: "agent-a", address: "127.0.0.1:18791" }
    ]
  });

  // 设置事件处理
  agentA.on("api_completed", async (data: any) => {
    console.log("\n📦 [前端虾] 收到 API 完成事件:");
    console.log("   端点:", data.endpoint);
    console.log("   准备开始前端开发...");
    
    // 写共享内存
    await agentA.memory.write("current_task", {
      task: "开发用户列表页面",
      apiReady: true,
      endpoint: data.endpoint
    });
    
    console.log("   ✅ 已更新任务状态");
  });

  agentA.on("database_designed", async (data: any) => {
    console.log("\n📊 [前端虾] 收到数据库设计完成事件:");
    console.log("   表:", data.tables);
    console.log("   开始设计前端组件...");
  });

  agentB.on("need_frontend", async (data: any) => {
    console.log("\n🎨 [后端虾] 收到需要前端的消息:");
    console.log("   任务:", data.task);
    console.log("   准备好提供 API 了！");
  });

  // 启动两个 Agent
  console.log("🚀 启动 Agent A (前端虾)...");
  await agentA.start();

  console.log("🚀 启动 Agent B (后端虾)...");
  await agentB.start();

  // 等待连接建立
  await new Promise(r => setTimeout(r, 1000));

  console.log("\n--- 开始协作流程 ---\n");

  // 步骤 1: 后端虾开始设计数据库
  console.log("📊 [后端虾] 开始设计数据库...");
  await agentB.memory.write("database_design", {
    tables: ["users", "products", "orders"],
    status: "designing"
  });
  await agentB.publish("database_designed", {
    tables: ["users", "products", "orders"]
  });

  await new Promise(r => setTimeout(r, 500));

  // 步骤 2: 后端虾开始写 API
  console.log("\n💻 [后端虾] 开始实现 API...");
  await agentB.memory.write("api_endpoints", {
    "GET /api/users": { status: "done" },
    "POST /api/users": { status: "done" }
  });
  await agentB.publish("api_completed", {
    endpoint: "/api/users",
    methods: ["GET", "POST"]
  });

  await new Promise(r => setTimeout(r, 500));

  // 步骤 3: 前端虾请求后端帮助
  console.log("\n🤝 [前端虾] 广播请求后端支持...");
  const availableBackends = await agentA.seekHelp(
    "需要用户相关的 API 文档",
    ["backend", "python"]
  );
  console.log("   响应的后端:", availableBackends);

  // 步骤 4: 直接对话
  console.log("\n💬 [前端虾] 直接联系后端虾...");
  await agentA.sendTo("agent-b", "get_api_docs", {
    endpoint: "/users"
  });

  // 等待响应
  await new Promise(r => setTimeout(r, 1000));

  // 查看共享内存
  console.log("\n📚 共享知识库内容:");
  const keys = await agentA.memory.keys();
  for (const key of keys) {
    const entry = await agentA.memory.read(key);
    console.log(`   - ${key}:`, JSON.stringify(entry?.value).slice(0, 50) + "...");
  }

  // 查看在线 Agent
  console.log("\n👥 在线 Agent:");
  const online = agentA.getOnlineAgents();
  for (const agent of online) {
    console.log(`   - ${agent.name} (${agent.id}): ${agent.capabilities.join(", ")}`);
  }

  // 停止
  console.log("\n🛑 停止 Agent...");
  await agentA.stop();
  await agentB.stop();

  console.log("\n✅ Demo 完成!");
}

// 运行示例
main().catch(console.error);
