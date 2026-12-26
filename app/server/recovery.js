/**
 * ============================================================================
 * [第一章·启动自愈恢复器] recovery.js（v1.76）
 * ============================================================================
 * 作用：
 * 1. 服务重启后，自动把上次卡死在 transcribing / summarizing 的课堂录音记录复位为 failed，
 *    防止按钮永久锁死无法重试。
 * 2. 清理上次录屏异常中断遗留的 .screen-tmp/session/*.png 临时帧（隐私不留图 + 不污染新会话）。
 * ============================================================================
 */
import fs from 'node:fs';
import path from 'node:path';

export function recoverInterruptedState(store, nowIso = () => new Date().toISOString()) {
  let fixedRecordings = 0;
  let cleanedFrames = 0;

  if (store && store.db && Array.isArray(store.db.data && store.db.data.lessonNotes)) {
    for (const n of store.db.data.lessonNotes) {
      if (n && (n.status === 'transcribing' || n.status === 'summarizing')) {
        n.status = 'failed';
        n.error = '上次任务因工作台重启中断，请重新点击重试';
        n.updatedAt = nowIso();
        fixedRecordings += 1;
      }
    }
    if (fixedRecordings > 0 && typeof store.save === 'function') {
      store.save();
    }
  }

  if (store && store.dataDir) {
    const orphanDir = path.join(store.dataDir, '.screen-tmp', 'session');
    try {
      if (fs.existsSync(orphanDir)) {
        for (const f of fs.readdirSync(orphanDir)) {
          if (f.endsWith('.png')) {
            fs.unlinkSync(path.join(orphanDir, f));
            cleanedFrames += 1;
          }
        }
      }
    } catch {
      /* 清理失败不拦启动 */
    }
  }

  return { fixedRecordings, cleanedFrames };
}
