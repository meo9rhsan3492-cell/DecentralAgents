/**
 * DecentralAgents 使用示例 - 单进程版本
 */

const { DecentralAgents } = require("../src/index.js");

async function main() {
  console.log("=== DecentralAgents Demo ===\n");

  // 使用不与 OpenClaw 冲突的端口 (19701, 19702)
  const agentA = new DecentralAgents({
    agentId: "agent-a",
    name: "前端虾",
    capabilities: ["frontend", "react", "typescript", "css"],
    networkMode: "lan",
    port: 19701
  });

  const agentB = new DecentralAgents({
    agentId: "agent-b",
    name: "后端虾",
    capabilities: ["backend", "python", "fastapi", "database"],
    networkMode: "lan", 
    port: 19702,
    peers: [
      { agentId: "agent-a", address: "127.0.0.1:19701" }
    ]
  });

  // 事件处理
  agentA.on("api_completed", async (data) => {
    console.log("\n📦 [前端虾] 收到 API 完成事件:");
    console.log("   端点:", data.endpoint);
    console.log("   准备开始前端开发...");
    await agentA.memory.write("current_task", { task: "开发用户列表", apiReady: true });
    console.log("   ✅ 已更新任务状态");
  });

  agentA.on("database_designed", async (data) => {
    console.log("\n📊 [前端虾] 收到数据库设计完成事件:");
    console.log("   表:", data.tables);
  });

  agentB.on("need_frontend", async (data) => {
    console.log("\n🎨 [后端虾] 收到需要前端的消息");
  });

  // 启动
  console.log("🚀 启动 Agent A (前端虾)...");
  await agentA.start();

  console.log("🚀 启动 Agent B (后端虾)...");
  await agentB.start();

  // 等待更长时间让连接建立
  await new Promise(r => setTimeout(r, 2000));

  console.log("\n--- 开始协作流程 ---\n");

  // 步骤 1: 后端设计数据库
  console.log("📊 [后端虾] 开始设计数据库...");
  await agentB.memory.write("database_design", { tables: ["users", "products"], status: "designing" });
  await agentB.publish("database_designed", { tables: ["users", "products"] });
  await new Promise(r => setTimeout(r, 300));

  // 步骤 2: 后端完成 API
  console.log("\n💻 [后端虾] 完成 API 实现...");
  await agentB.memory.write("api_endpoints", { "GET /api/users": { status: "done" } });
  await agentB.publish("api_completed", { endpoint: "/api/users", methods: ["GET", "POST"] });
  await new Promise(r => setTimeout(r, 300));

  // 步骤 3: 前端请求帮助
  console.log("\n🤝 [前端虾] 寻求后端帮助...");
  const responders = await agentA.seekHelp("需要用户API文档", ["backend"]);
  console.log("   响应的后端:", responders.length > 0 ? responders : "无响应");

  // 步骤 4: 直接对话
  console.log("\n💬 [前端虾] 联系后端虾...");
  await agentA.sendTo("agent-b", "get_docs", { endpoint: "/users" });
  await new Promise(r => setTimeout(r, 300));

  // 查看共享内存
  console.log("\n📚 共享知识库 (前端虾):");
  const keys = await agentA.memory.keys();
  if (keys.length === 0) {
    console.log("   (空)");
  } else {
    for (const key of keys.slice(0, 3)) {
      const entry = await agentA.memory.read(key);
      console.log(`   - ${key}: ${JSON.stringify(entry?.value).slice(0, 40)}...`);
    }
  }

  // 查看在线 Agent
  console.log("\n👥 在线 Agent:");
  const online = agentA.getOnlineAgents();
  if (online.length === 0) {
    console.log("   (无其他 Agent 在线)");
  } else {
    for (const agent of online) {
      console.log(`   - ${agent.name}: ${agent.capabilities.join(", ")}`);
    }
  }

  // 停止
  console.log("\n🛑 停止...");
  await agentA.stop();
  await agentB.stop();

  console.log("\n✅ Demo 完成!");
  console.log("\n=== 输出结束 ===");
}

main().catch(console.error);
