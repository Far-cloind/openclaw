import { listAgentIds, resolveAgentWorkspaceDir } from "../../../agents/agent-scope.js";
import { createDefaultDeps } from "../../../cli/deps.js";
import { loadSessionStore, resolveStorePath } from "../../../config/sessions/store.js";
import { runBootOnce } from "../../../gateway/boot.js";
import { createSubsystemLogger } from "../../../logging/subsystem.js";
import type { HookHandler } from "../../hooks.js";
import { isGatewayStartupEvent } from "../../internal-hooks.js";
import { resolveDefaultAgentId, resolveAllAgentSessionStoreTargetsSync } from "../../../config/sessions.js";
import { normalizeAgentId } from "../../../routing/session-key.js";

const log = createSubsystemLogger("hooks/boot-md");

// 辅助函数：获取指定 agent 的所有会话 keys
function getAllSessionKeysForAgent(cfg: any, agentId: string): string[] {
  const agentIdsSet = new Set(listAgentIds(cfg));
  const allStores = resolveAllAgentSessionStoreTargetsSync(cfg);
  const sessionKeys = new Set<string>();
  
  for (const target of allStores) {
    const targetAgentId = normalizeAgentId(target.agentId);
    if (agentIdsSet.has(targetAgentId)) {
      const store = loadSessionStore(target.storePath);
      for (const key of Object.keys(store)) {
        sessionKeys.add(key);
      }
    }
  }
  
  return Array.from(sessionKeys);
}

const TARGET_CHAT_ID = "oc_6c4f83e6dddf2d4c79eacdbfe2c8bbd8"; // 银河光景飞书群

const runBootChecklist: HookHandler = async (event) => {
  if (!isGatewayStartupEvent(event)) {
    return;
  }

  if (!event.context.cfg) {
    return;
  }

  const cfg = event.context.cfg;
  const deps = event.context.deps ?? createDefaultDeps();
  const agentIds = listAgentIds(cfg);

  for (const agentId of agentIds) {
    const workspaceDir = resolveAgentWorkspaceDir(cfg, agentId);
    
    // 获取这个 agent 的所有会话 keys
    const sessionKeys = getAllSessionKeysForAgent(cfg, agentId);
    
    // 只对目标飞书群的会话运行 BOOT.md
    const filteredSessionKeys = sessionKeys.filter(sessionKey => {
      // 会话 key 格式：agent:main:feishu:group:oc_xxx
      return sessionKey.includes(`group:${TARGET_CHAT_ID}`);
    });
    
    log.info("boot-md filtering sessions", {
      agentId,
      totalSessionKeys: sessionKeys.length,
      filteredSessionKeys: filteredSessionKeys.length,
      chatId: TARGET_CHAT_ID,
    });
    
    // 只对目标群会话运行 BOOT.md
    for (const sessionKey of filteredSessionKeys) {
      const result = await runBootOnce({ 
        cfg, 
        deps, 
        workspaceDir, 
        agentId,
        sessionKeys: [sessionKey] // 传入单个会话键
      });
      
      if (result.status === "failed") {
        log.warn("boot-md failed for session startup run", {
          agentId,
          workspaceDir,
          sessionKey,
          reason: result.reason,
        });
        continue;
      }
      if (result.status === "skipped") {
        log.debug("boot-md skipped for session startup run", {
          agentId,
          workspaceDir,
          sessionKey,
          reason: result.reason,
        });
      }
    }
  }
};

export default runBootChecklist;
