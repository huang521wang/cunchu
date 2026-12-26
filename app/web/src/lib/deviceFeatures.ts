/**
 * ============================================================================
 * [三端适配·端专属功能注册表] deviceFeatures.ts（v1.76）
 * ============================================================================
 * 【给阿珑 & 千问 3.8 Flash 的专属功能开发指南】
 *
 * 以后要给「手机端」或「平板端」或「电脑端」单独加功能时，只遵守 3 条铁律：
 *   1. 新功能组件放到对应独立目录：
 *      - 手机独占：web/src/features/phone/你的功能.tsx
 *      - 平板独占：web/src/features/pad/你的功能.tsx
 *      - 电脑独占：web/src/features/pc/你的功能.tsx
 *   2. 在下方 DEVICE_FEATURES 数组里加 1 条注册项，明确写死 platforms: ['phone'] 或 ['pad'] 或 ['pc']。
 *   3. 绝对不要去改别的端的样式，也不要把手机/平板专属代码硬塞进 Assistant.tsx！
 *
 * 【硬隔离保证】
 *   - 不在 platforms 里的端：完全不渲染、不触发 lazy() 下载 JS、不占快捷键、零 DOM 干扰。
 *   - 老手机版原有功能不受任何影响；以后加新功能也不会串台打扰其他端。
 * ============================================================================
 */
import type { DeviceKind } from './device';

/** 端专属功能挂载位置 */
export type FeatureSlot = 'toolbox' | 'topbar' | 'panel';

export interface DeviceFeatureDef {
  /** 唯一英文 ID（不要和 MODULE_TABS 现有 key 冲突） */
  id: string;
  /** 显示名称 */
  label: string;
  /** 图标 */
  emoji: string;
  /** 简短说明 */
  desc: string;
  /** 允许生效的端（硬隔离：未列出的端完全不可见、不加载） */
  platforms: readonly DeviceKind[];
  /** 挂载槽位（预留扩展：toolbox=工具箱页签 / topbar=顶栏快捷 / panel=端专属轻量卡） */
  slot: FeatureSlot;
  /** 是否启用（设为 false 可随时无痛关闭而不删代码） */
  enabled?: boolean;
}

/**
 * [三端适配·START:feature-registry]
 * 当前已登记的端专属功能清单。
 * 示例（未来新增手机专属功能时照抄这一行即可）：
 *   {
 *     id: 'phone-quick-voice',
 *     label: '语音速记',
 *     emoji: '🎙️',
 *     desc: '仅手机端可见的语音快速记事入口',
 *     platforms: ['phone'] as const,
 *     slot: 'panel',
 *     enabled: true,
 *   }
 */
export const DEVICE_FEATURES: readonly DeviceFeatureDef[] = [
  // 保留给手机/平板/电脑三端各自的扩展清单；当前既有内置模块已在 Assistant.tsx 的 MODULE_TABS 按 devices 分流。
  // 未来新增某端独占功能时，只需往此数组追加条目，无需改动三端公共壳层。
];

/** 查询某个端当前启用的全部专属功能（未命中的端返回空数组，零打扰） */
export function getFeaturesForDevice(
  device: DeviceKind,
  slot?: FeatureSlot,
): DeviceFeatureDef[] {
  return DEVICE_FEATURES.filter(
    (f) => f.enabled !== false && f.platforms.includes(device) && (!slot || f.slot === slot),
  );
}

/** 查询某个功能 ID 是否允许在指定端出现 */
export function isFeatureAllowedOnDevice(id: string, device: DeviceKind): boolean {
  const hit = DEVICE_FEATURES.find((f) => f.id === id && f.enabled !== false);
  return Boolean(hit && hit.platforms.includes(device));
}
/** [三端适配·END:feature-registry] */
