export interface Base {
  id: string;
  /** 服务端递增序号：同一毫秒内创建的多条记录也能稳定排序 */
  seq: number;
  createdAt: string;
  updatedAt: string;
}

export interface Task extends Base {
  title: string;
  date: string;
  priority: 'high' | 'mid' | 'none';
  /** 计划开始时间 HH:mm（可空） */
  time?: string;
  /** 预计用时（自由文本，如 "1 小时"，可空） */
  estimate?: string;
  /** 备注（可空） */
  note?: string;
  done: boolean;
  doneAt: string | null;
}

export interface Memo extends Base {
  text: string;
}

export interface Memory extends Base {
  /** 所属树枝：about / work / life / preference / idea */
  branch: string;
  text: string;
  pinned: boolean;
  source: 'manual' | 'chat';
}

export interface Idea extends Base {
  text: string;
}

export interface ContentItem extends Base {
  title: string;
  platform: string;
  status: 'idea' | 'writing' | 'ready' | 'published';
  plannedDate: string;
  draft: string;
  note: string;
  link: string;
}

export interface PublishStat extends Base {
  itemId: string;
  date: string;
  reads: number;
  likes: number;
  comments: number;
}

export interface Project extends Base {
  name: string;
  status: 'active' | 'paused' | 'done';
  desc: string;
}

export interface ProjectTask extends Base {
  projectId: string;
  title: string;
  status: 'todo' | 'doing' | 'done';
  priority: 'high' | 'mid' | 'none';
  note: string;
}

export interface DevLog extends Base {
  projectId: string;
  text: string;
}

export interface Client extends Base {
  name: string;
  note: string;
}

export interface FollowUp extends Base {
  clientId: string;
  text: string;
  dueDate: string;
  done: boolean;
}

export interface CommLog extends Base {
  clientId: string;
  date: string;
  text: string;
}

export interface TimeEntry extends Base {
  clientId: string;
  date: string;
  hours: number;
  note: string;
  source: 'timer' | 'manual';
}

export interface WorkoutLog extends Base {
  date: string;
  content: string;
  note: string;
}

export interface WeightLog extends Base {
  date: string;
  weight: number;
}

export interface MealDay extends Base {
  date: string;
  breakfast: string;
  lunch: string;
  dinner: string;
  snack: string;
  water: number;
}

export interface GameItem extends Base {
  name: string;
  category: 'game' | 'movie' | 'other';
  status: 'wish' | 'playing' | 'done' | 'shelved';
  progressNote: string;
}

export interface PlayLog extends Base {
  itemId: string;
  date: string;
  hours: number;
  note: string;
}

export interface Settings {
  theme: 'light' | 'dark' | 'system';
  platforms: string[];
  weeklyPlan: string[];
  /** 游戏周计划：周一到周日各一格 */
  gamePlan: string[];
  waterGoal: number;
  /** 本地模型服务（OpenAI 兼容接口，只连本机） */
  modelApi?: { baseUrl: string; model: string };
  /** 是否让 AI 助手在对话时带上记忆树的内容 */
  memoryEnabled?: boolean;
}

export interface AllData {
  tasks: Task[];
  memos: Memo[];
  memories: Memory[];
  ideas: Idea[];
  contentItems: ContentItem[];
  publishStats: PublishStat[];
  projects: Project[];
  projectTasks: ProjectTask[];
  devLogs: DevLog[];
  clients: Client[];
  followUps: FollowUp[];
  commLogs: CommLog[];
  timeEntries: TimeEntry[];
  workoutLogs: WorkoutLog[];
  weightLogs: WeightLog[];
  mealDays: MealDay[];
  gameItems: GameItem[];
  playLogs: PlayLog[];
}

export type CollectionName = keyof AllData;

export type PageKey =
  | 'home'
  | 'today'
  | 'assistant'
  | 'media'
  | 'dev'
  | 'consulting'
  | 'fitness'
  | 'diet'
  | 'games'
  | 'design'
  | 'settings';
