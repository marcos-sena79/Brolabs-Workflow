import React, { createContext, useContext, useState, useEffect, useMemo, ReactNode, useCallback } from 'react';
import confetti from 'canvas-confetti';
import {
  Board,
  Member,
  Task,
  IntegrationConfig,
  ActivityItem,
  WebhookLog,
  ViewTab,
  SubTask,
  WorkLog,
  TaskComment,
  IntegrationPlatform,
  EmailNotification,
  EmailSettings,
  DependencyType,
  TaskAttachment,
  BoardPermissions,
  PermissionFlag,
  MemberPreferences,
  DailyTodo,
  TodoSuggestion,
  Note,
  NoteAiAction,
  TagDef,
  Sprint,
  IssueType,
} from '../types';
import { api } from '../services/api';
import { normalizeAssigneeIds, taskHasAssignee } from '../utils/taskAssignees';
import { useAuth } from './AuthContext';
import { useTheme } from './ThemeContext';
import { getTaskHours, getTodoColumnId, hasManualEstimate, isTaskDone } from '../utils/agileHelpers';
import { playSound, SoundEvent } from '../utils/sound';
import { EMPTY_BOARD, EMPTY_MEMBER, resolveInitialState } from '../utils/initialDataFlow';
import {
  BACKLOG_COLUMN_ID,
  getActiveSprint,
  sortBoardSprints,
  sprintIdForNewTask,
  sprintIdForStatusChange,
} from '../utils/sprints';

interface ActiveTimer {
  taskId: string;
  startTime: number;
  elapsedSeconds: number;
  isRunning: boolean;
}

interface FilterState {
  searchQuery: string;
  selectedAssigneeId: string;
  selectedPriority: string;
  /** Tipos selecionados no filtro; lista vazia = todos os tipos. */
  selectedIssueTypes: IssueType[];
  selectedEpicId: string;
  onlyMyTasks: boolean;
  onlyBlockedTasks?: boolean;
}

interface AgileContextType {
  boards: Board[];
  currentBoardId: string;
  currentBoard: Board;
  tasks: Task[];
  boardTasks: Task[];
  filteredBoardTasks: Task[];
  sprints: Sprint[];
  /** Sprints do board atual: ativa, planejadas e concluídas */
  boardSprints: Sprint[];
  activeSprint?: Sprint;
  members: Member[];
  currentUser: Member;
  activityLogs: ActivityItem[];
  integrations: IntegrationConfig[];
  webhookLogs: WebhookLog[];
  currentView: ViewTab;
  filters: FilterState;
  activeTimer: ActiveTimer | null;
  selectedTaskModalId: string | null;
  isCreateModalOpen: boolean;
  isShortcutsModalOpen: boolean;
  isCommandPaletteOpen: boolean;
  isBoardSettingsOpen: boolean;
  isTaskArchiveOpen: boolean;
  archivedTasks: Task[];
  isArchivedTasksLoading: boolean;

  // Authentication
  isAuthenticated: boolean;
  login: (token: string, member: Member) => void;
  logout: () => void;

  // Database Connection Status
  isLoading: boolean;
  dbConnected: boolean;
  refetchDbData: () => Promise<void>;

  // Setters & Nav
  setCurrentBoardId: (id: string) => void;
  setCurrentView: (view: ViewTab) => void;
  setCurrentUserId: (id: string) => void;
  setFilters: React.Dispatch<React.SetStateAction<FilterState>>;
  setSelectedTaskModalId: (id: string | null) => void;
  setIsCreateModalOpen: (open: boolean) => void;
  setIsShortcutsModalOpen: (open: boolean) => void;
  setIsCommandPaletteOpen: (open: boolean) => void;
  setIsBoardSettingsOpen: (open: boolean) => void;
  setIsTaskArchiveOpen: (open: boolean) => void;

  // Task Operations
  createTask: (taskData: {
    title: string;
    description: string;
    issueType: Task['issueType'];
    priority: Task['priority'];
    statusId: string;
    assigneeId?: string;
    assigneeIds?: string[];
    epicId?: string;
    parentId?: string;
    estimatedHours: number;
    storyPoints: number;
    dueDate: string;
    tags?: string[];
    sprintId?: string | null;
  }) => Task;
  updateTask: (taskId: string, updates: Partial<Task>) => void;
  moveTask: (taskId: string, targetStatusId: string) => void;
  moveTaskToBoard: (taskId: string, targetBoardId: string, targetStatusId: string) => Promise<Task>;
  deleteTask: (taskId: string) => void;
  archiveTask: (taskId: string, force?: boolean) => Promise<void>;
  unarchiveTask: (taskId: string) => Promise<void>;
  fetchArchivedTasks: () => Promise<void>;

  addSubtask: (taskId: string, title: string, estimatedHours?: number, assigneeIds?: string[]) => void;
  toggleSubtask: (taskId: string, subtaskId: string) => void;
  deleteSubtask: (taskId: string, subtaskId: string) => void;
  reorderSubtasks: (taskId: string, sourceIndex: number, destinationIndex: number) => void;

  // Task Dependencies & Blockers
  addDependency: (sourceTaskId: string, targetTaskId: string, type: DependencyType) => void;
  removeDependency: (taskId: string, targetTaskId: string) => void;

  // Worklog & Comments
  addWorklog: (taskId: string, hours: number, date: string, comment: string) => void;
  addComment: (taskId: string, text: string) => void;

  // Board Operations
  createBoard: (board: { name: string; key: string; description: string; sprintName: string }) => void;
  updateBoard: (boardId: string, updates: Partial<Board>) => void;
  /** Exclui o quadro (com tarefas e sprints) e troca para outro quadro disponível */
  deleteBoard: (boardId: string) => Promise<void>;

  // Sprints
  createSprint: (data: { name: string; goal: string; startDate: string; endDate: string }) => Promise<Sprint>;
  updateSprint: (
    sprintId: string,
    updates: Partial<Pick<Sprint, 'name' | 'goal' | 'startDate' | 'endDate'>>
  ) => Promise<void>;
  deleteSprint: (sprintId: string) => Promise<void>;
  startSprint: (sprintId: string) => Promise<void>;
  completeSprint: (
    sprintId: string,
    moveToSprintId: string | null
  ) => Promise<{ doneCount: number; carriedOverCount: number }>;
  /** Move a tarefa para uma sprint (null = backlog), ajustando a coluna */
  moveTaskToSprint: (taskId: string, sprintId: string | null) => void;
  addColumn: (data: {
    title: string;
    accentColor?: string;
    wipLimit?: number | null;
    isDone?: boolean;
  }) => Promise<void>;
  updateColumn: (
    columnId: string,
    data: { title?: string; accentColor?: string; wipLimit?: number | null; isDone?: boolean; hidden?: boolean }
  ) => Promise<void>;
  reorderColumns: (order: string[]) => Promise<void>;
  deleteColumn: (columnId: string, reassignTo?: string) => Promise<void>;

  // Members
  addMember: (member: Omit<Member, 'id'>) => void;
  updateMember: (memberId: string, updates: Partial<Member>) => void;
  /** Reflete localmente um membro criado/alterado pela Gestão de Usuários (já persistido) */
  upsertMemberLocal: (member: Member) => void;
  /** Remove localmente um membro excluído pela Gestão de Usuários (já persistido) */
  removeMemberLocal: (memberId: string) => void;

  // Integrations
  updateIntegrationConfig: (platform: IntegrationPlatform, updates: Partial<IntegrationConfig>) => void;
  sendTestWebhook: (platform: IntegrationPlatform) => Promise<boolean>;

  // Timer
  startTimer: (taskId: string) => void;
  pauseTimer: () => void;
  resumeTimer: () => void;
  stopTimer: () => void;
  stopTimerAndLogWork: (comment?: string) => void;

  // Email Notifications
  emailNotifications: EmailNotification[];
  emailSettings: EmailSettings;
  isEmailDrawerOpen: boolean;
  setIsEmailDrawerOpen: (open: boolean) => void;
  lastEmailAlertToast: EmailNotification | null;
  clearEmailAlertToast: () => void;
  triggerEmailAlert: (alertData: {
    triggerType: 'status_change' | 'mention';
    taskId: string;
    taskKey: string;
    taskTitle: string;
    recipientEmail: string;
    recipientName: string;
    senderName: string;
    subject: string;
    contentPreview: string;
    htmlBody: string;
  }) => void;
  updateEmailSettings: (settings: Partial<EmailSettings>) => void;
  markEmailAsRead: (id: string) => void;
  markAllEmailsAsRead: () => Promise<number> | void;
  clearEmailHistory: () => Promise<number> | void;
  deleteEmailNotification: (id: string) => void;
  retryEmailNotification: (id: string) => Promise<void>;

  // Preferências de som do membro (item 3.3)
  soundPreferences: MemberPreferences;
  updateSoundPreferences: (updates: MemberPreferences) => void;
  playSoundEvent: (event: SoundEvent) => void;

  // Permissões por board (item 5.1)
  myPermissions: Record<string, BoardPermissions>;
  can: (flag: PermissionFlag, boardId?: string) => boolean;
  /** Usuário logado tem perfil de sistema 'admin' (gestão de usuários) */
  isAdmin: boolean;

  // Anexos de tarefas (item 2.1)
  attachmentsByTask: Record<string, TaskAttachment[]>;
  isAttachmentsLoading: boolean;
  fetchTaskAttachments: (taskId: string) => Promise<void>;
  uploadTaskAttachment: (
    taskId: string,
    file: File,
    onProgress?: (pct: number) => void
  ) => Promise<void>;
  deleteTaskAttachment: (taskId: string, attachmentId: string) => Promise<void>;

  // Modal de acesso ao quadro (item 5.1)
  isBoardAccessOpen: boolean;
  setIsBoardAccessOpen: (open: boolean) => void;

  // To-Do do dia (item 2.4)
  dailyTodos: DailyTodo[];
  todoSuggestions: TodoSuggestion[];
  isTodosLoading: boolean;
  fetchDailyTodos: (date?: string) => Promise<void>;
  createDailyTodo: (input: { title: string; dueDate?: string; boardId?: string }) => Promise<DailyTodo>;
  toggleDailyTodo: (id: string, done: boolean) => void;
  updateDailyTodo: (id: string, updates: { title?: string; dueDate?: string; position?: number }) => Promise<void>;
  deleteDailyTodo: (id: string) => void;
  createTodoFromTask: (taskId: string) => Promise<DailyTodo>;

  // Notas + IA (item 4.1)
  notes: Note[];
  isNotesLoading: boolean;
  fetchNotes: (boardId: string) => Promise<void>;
  createNote: (input: { title?: string; content?: string }) => Promise<Note>;
  updateNote: (id: string, updates: { title?: string; content?: string; pinned?: boolean }) => Promise<Note>;
  deleteNote: (id: string) => void;
  createNoteFromSprint: () => Promise<Note>;
  runNoteAi: (id: string, action: NoteAiAction) => Promise<{ content: string }>;
  runTaskAi: (id: string) => Promise<{ content: string }>;

  // Etiquetas globais (item 2.2)
  tagCatalog: TagDef[];
  fetchTags: () => Promise<void>;
  createTag: (input: { name: string; color?: string }) => Promise<TagDef>;
  updateTag: (id: string, input: { name?: string; color?: string }) => Promise<TagDef>;
  deleteTag: (id: string, removeFromTasks?: boolean) => Promise<{ removedFromTasks: number }>;
  colorForTag: (name: string) => string;
  isTagsManagerOpen: boolean;
  setIsTagsManagerOpen: (open: boolean) => void;

  // Reset
  resetToDemoData: () => void;
}

// Fonte de verdade: backend via GET /api/initial-state. Placeholders vazios
// (sem dados fictícios) evitam crashes de tipagem em memos derivados quando
// ainda não existe board/membro real — o App gateia loading/erro/vazio antes
// de renderizar a UI (src/utils/initialDataFlow.ts).
const EMPTY_BOARD_PLACEHOLDER = EMPTY_BOARD;
const EMPTY_MEMBER_PLACEHOLDER = EMPTY_MEMBER;

const AgileContext = createContext<AgileContextType | undefined>(undefined);

export const AgileProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Authentication (from AuthContext)
  const { member: authMember, login: authLogin, logout: authLogout, isAuthenticated: authIsAuthenticated, isLoading: authIsLoading } = useAuth();

  // Tema (item 5.4) — servidor vence sobre o local
  const { hydrateFromServer: hydrateTheme } = useTheme();

  const [isLoading, setIsLoading] = useState(true);
  const [dbConnected, setDbConnected] = useState(true);

  const [boards, setBoards] = useState<Board[]>([]);
  const [sprints, setSprints] = useState<Sprint[]>([]);
  const [currentBoardId, setCurrentBoardIdState] = useState<string>('');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [currentUserId, setCurrentUserIdState] = useState<string>('');
  const [integrations, setIntegrations] = useState<IntegrationConfig[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityItem[]>([]);
  const [webhookLogs, setWebhookLogs] = useState<WebhookLog[]>([]);

  const [currentView, setCurrentView] = useState<ViewTab>('kanban');
  const [selectedTaskModalId, setSelectedTaskModalId] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isBoardSettingsOpen, setIsBoardSettingsOpen] = useState(false);
  const [isTaskArchiveOpen, setIsTaskArchiveOpen] = useState(false);
  const [archivedTasks, setArchivedTasks] = useState<Task[]>([]);
  const [isArchivedTasksLoading, setIsArchivedTasksLoading] = useState(false);

  // Permissões + anexos (itens 5.1 / 2.1)
  const [myPermissions, setMyPermissions] = useState<Record<string, BoardPermissions>>({});
  const [isAdmin, setIsAdmin] = useState(false);
  const [attachmentsByTask, setAttachmentsByTask] = useState<Record<string, TaskAttachment[]>>({});
  const [isAttachmentsLoading, setIsAttachmentsLoading] = useState(false);
  const [isBoardAccessOpen, setIsBoardAccessOpen] = useState(false);

  const [filters, setFilters] = useState<FilterState>({
    searchQuery: '',
    selectedAssigneeId: 'all',
    selectedPriority: 'all',
    selectedIssueTypes: [],
    selectedEpicId: 'all',
    onlyMyTasks: false,
    onlyBlockedTasks: false,
  });

  const [activeTimer, setActiveTimer] = useState<ActiveTimer | null>(null);

  // Email Notification States
  const [emailNotifications, setEmailNotifications] = useState<EmailNotification[]>([]);
  const [emailSettings, setEmailSettings] = useState<EmailSettings>({
    enabled: true,
    senderEmail: 'flowpulse-agile@techcorp.com.br',
    senderName: 'FlowPulse Notification Hub',
    notifyOnStatusChange: true,
    notifyOnMentions: true,
    notifyReporterOnDone: true,
  });

  const [isEmailDrawerOpen, setIsEmailDrawerOpen] = useState(false);
  const [lastEmailAlertToast, setLastEmailAlertToast] = useState<EmailNotification | null>(null);

  // Preferências de som do membro (item 3.3) — default local, hidratadas do servidor
  const DEFAULT_SOUND_PREFS: MemberPreferences = {
    soundEnabled: true,
    soundVolume: 0.5,
    soundEvent: 'soft',
  };
  const [soundPreferences, setSoundPreferences] = useState<MemberPreferences>(() => {
    try {
      const raw = localStorage.getItem('brolabs_prefs');
      if (raw) return { ...DEFAULT_SOUND_PREFS, ...JSON.parse(raw) };
    } catch {
      // fallback silencioso
    }
    return DEFAULT_SOUND_PREFS;
  });

  // To-Do do dia (item 2.4)
  const [dailyTodos, setDailyTodos] = useState<DailyTodo[]>([]);
  const [todoSuggestions, setTodoSuggestions] = useState<TodoSuggestion[]>([]);
  const [isTodosLoading, setIsTodosLoading] = useState(false);

  // Notas do board atual (item 4.1)
  const [notes, setNotes] = useState<Note[]>([]);
  const [isNotesLoading, setIsNotesLoading] = useState(false);

  // Etiquetas globais (item 2.2)
  const [tagCatalog, setTagCatalog] = useState<TagDef[]>([]);
  const [isTagsManagerOpen, setIsTagsManagerOpen] = useState(false);

  // Fetch all initial data from NeonDB backend — backend é a fonte de verdade:
  // a resposta substitui integralmente as coleções (inclusive com listas vazias);
  // nunca mistura com dados demo/placeholder (src/utils/initialDataFlow.ts).
  const fetchDbData = useCallback(async () => {
    try {
      setIsLoading(true);
      const data = await api.getInitialState();
      const resolved = resolveInitialState(data);
      setBoards(resolved.boards);
      setSprints(data.sprints || []);
      setMembers(resolved.members);
      setTasks(data.tasks || []);
      setActivityLogs(data.activityLogs || []);
      setIntegrations(data.integrations || []);
      setWebhookLogs(data.webhookLogs || []);
      setMyPermissions(data.myPermissions || {});
      setIsAdmin(Boolean(data.isAdmin));
      if (data.emailSettings) {
        setEmailSettings(data.emailSettings);
      }
      setEmailNotifications(data.emailNotifications || []);

      // Preferências de som: servidor é autoridade, localStorage é cache offline
      if (data.preferences && Object.keys(data.preferences).length > 0) {
        const merged = { ...DEFAULT_SOUND_PREFS, ...data.preferences };
        setSoundPreferences(merged);
        try {
          localStorage.setItem('brolabs_prefs', JSON.stringify(merged));
        } catch {
          // sem storage — ok
        }
        if (data.preferences.theme) hydrateTheme(data.preferences.theme);
      }

      setCurrentBoardIdState(resolved.currentBoardId);
      setCurrentUserIdState(resolved.currentUserId);

      // Catálogo de etiquetas global (item 2.2) — silencioso se falhar
      api.getTags().then(setTagCatalog).catch(() => {});

      setDbConnected(true);
    } catch (err) {
      console.error('Falha ao conectar com o backend NeonDB:', err);
      // Sem fallback demo: em erro, o App exibe estado de desconexão
      // (deriveAppStatus) em vez de conteúdo fictício.
      setDbConnected(false);
    } finally {
      setIsLoading(false);
    }
  }, [hydrateTheme]);

  useEffect(() => {
    fetchDbData();
  }, [fetchDbData]);

  const can = useCallback(
    (flag: PermissionFlag, boardId?: string): boolean => {
      const id = boardId || currentBoardId;
      const perms = myPermissions[id];
      if (!perms) return true; // ainda sem info — o backend continua sendo a autoridade
      return Boolean(perms[flag]);
    },
    [myPermissions, currentBoardId]
  );

  const setCurrentBoardId = (id: string) => {
    setCurrentBoardIdState(id);
    setArchivedTasks([]);
    api.setAppSetting('current_board_id', id).catch(console.error);
  };

  const setCurrentUserId = (id: string) => {
    setCurrentUserIdState(id);
    api.setAppSetting('current_user_id', id).catch(console.error);
  };

  // Active Timer Tick effect
  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if (activeTimer && activeTimer.isRunning) {
      interval = setInterval(() => {
        setActiveTimer((prev) => (prev ? { ...prev, elapsedSeconds: prev.elapsedSeconds + 1 } : null));
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [activeTimer?.isRunning]);

  // Global Keyboard Shortcuts System (Jira / Linear Style)
  useEffect(() => {
    let pendingGKey = false;
    let pendingGTimeout: NodeJS.Timeout | null = null;

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isInput) {
        if (e.key === 'Escape') {
          (target as HTMLElement).blur();
        }
        return;
      }

      if (e.key === 'Escape') {
        if (isEmailDrawerOpen) {
          setIsEmailDrawerOpen(false);
          return;
        }
        if (isCommandPaletteOpen) {
          setIsCommandPaletteOpen(false);
          return;
        }
        if (isBoardSettingsOpen) {
          setIsBoardSettingsOpen(false);
          return;
        }
        if (isTagsManagerOpen) {
          setIsTagsManagerOpen(false);
          return;
        }
        if (isTaskArchiveOpen) {
          setIsTaskArchiveOpen(false);
          return;
        }
        if (isShortcutsModalOpen) {
          setIsShortcutsModalOpen(false);
          return;
        }
        if (selectedTaskModalId) {
          setSelectedTaskModalId(null);
          return;
        }
        if (isCreateModalOpen) {
          setIsCreateModalOpen(false);
          return;
        }
      }

      if (
        isCreateModalOpen ||
        selectedTaskModalId ||
        isShortcutsModalOpen ||
        isCommandPaletteOpen ||
        isEmailDrawerOpen ||
        isBoardSettingsOpen ||
        isTagsManagerOpen ||
        isTaskArchiveOpen
      ) {
        return;
      }

      const key = e.key.toLowerCase();

      if (pendingGKey) {
        pendingGKey = false;
        if (pendingGTimeout) clearTimeout(pendingGTimeout);

        switch (key) {
          case 'k':
            e.preventDefault();
            setCurrentView('kanban');
            return;
          case 'b':
            e.preventDefault();
            setCurrentView('backlog');
            return;
          case 't':
            e.preventDefault();
            setCurrentView('my_todo');
            return;
          case 'n':
            e.preventDefault();
            setCurrentView('notes');
            return;
          case 'd':
            e.preventDefault();
            setCurrentView('daily_dashboard');
            return;
          case 'r':
            e.preventDefault();
            setCurrentView('productivity_reports');
            return;
          case 'm':
            e.preventDefault();
            setCurrentView('member_performance');
            return;
          case 'i':
            e.preventDefault();
            setCurrentView('integrations');
            return;
        }
      }

      if (key === 'g' && !e.metaKey && !e.ctrlKey) {
        pendingGKey = true;
        pendingGTimeout = setTimeout(() => {
          pendingGKey = false;
        }, 1200);
        return;
      }

      if (e.key === '1') {
        e.preventDefault();
        setCurrentView('kanban');
        return;
      }
      if (e.key === '2') {
        e.preventDefault();
        setCurrentView('backlog');
        return;
      }
      if (e.key === '3') {
        e.preventDefault();
        setCurrentView('my_todo');
        return;
      }
      if (e.key === '8') {
        e.preventDefault();
        setCurrentView('notes');
        return;
      }
      if (e.key === '9') {
        e.preventDefault();
        setCurrentView('daily_dashboard');
        return;
      }
      if (e.key === '4') {
        e.preventDefault();
        setCurrentView('time_tracking');
        return;
      }
      if (e.key === '5') {
        e.preventDefault();
        setCurrentView('productivity_reports');
        return;
      }
      if (e.key === '6') {
        e.preventDefault();
        setCurrentView('member_performance');
        return;
      }
      if (e.key === '7') {
        e.preventDefault();
        setCurrentView('integrations');
        return;
      }

      if (key === 'c' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setIsCreateModalOpen(true);
        return;
      }

      if (key === 'e' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setIsEmailDrawerOpen((prev) => !prev);
        return;
      }

      if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
        e.preventDefault();
        setIsShortcutsModalOpen(true);
        return;
      }

      if (e.key === '/' && !e.shiftKey) {
        e.preventDefault();
        const searchInput = document.querySelector('input[placeholder*="Pesquisar"]') as HTMLInputElement | null;
        if (searchInput) {
          searchInput.focus();
          searchInput.select();
        }
        return;
      }

      if (key === 'm' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setFilters((prev) => ({ ...prev, onlyMyTasks: !prev.onlyMyTasks }));
        return;
      }

      if (key === 't' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        if (activeTimer) {
          if (activeTimer.isRunning) pauseTimer();
          else resumeTimer();
        } else {
          const board = boards.find((b) => b.id === currentBoardId) || boards[0] || EMPTY_BOARD_PLACEHOLDER;
          const taskCandidate = tasks.find((t) => t.boardId === currentBoardId && !isTaskDone(board, t.statusId));
          if (taskCandidate) {
            startTimer(taskCandidate.id);
          }
        }
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (pendingGTimeout) clearTimeout(pendingGTimeout);
    };
  }, [
    isCreateModalOpen,
    selectedTaskModalId,
    isShortcutsModalOpen,
    isCommandPaletteOpen,
    isBoardSettingsOpen,
    isTagsManagerOpen,
    isTaskArchiveOpen,
    isEmailDrawerOpen,
    activeTimer,
    currentBoardId,
    boards,
    tasks,
  ]);

  // Derived current board and user (placeholders vazios sem dados reais —
  // a UI só monta quando existe board, via deriveAppStatus no App)
  const currentBoard = useMemo(() => {
    return boards.find((b) => b.id === currentBoardId) || boards[0] || EMPTY_BOARD_PLACEHOLDER;
  }, [boards, currentBoardId]);

  const currentUser = useMemo(() => {
    if (authMember) return authMember;
    return members.find((m) => m.id === currentUserId) || members[0] || EMPTY_MEMBER_PLACEHOLDER;
  }, [members, currentUserId, authMember]);

  const boardSprints = useMemo(() => sortBoardSprints(sprints, currentBoard.id), [sprints, currentBoard.id]);
  const activeSprint = useMemo(() => getActiveSprint(sprints, currentBoard.id), [sprints, currentBoard.id]);

  // Tasks for current board
  const boardTasks = useMemo(() => {
    return tasks.filter((t) => t.boardId === currentBoard.id);
  }, [tasks, currentBoard.id]);

  // Filtered tasks for current board
  const filteredBoardTasks = useMemo(() => {
    return boardTasks.filter((task) => {
      if (filters.searchQuery.trim()) {
        const query = filters.searchQuery.toLowerCase();
        const matchesKey = task.key.toLowerCase().includes(query);
        const matchesTitle = task.title.toLowerCase().includes(query);
        const matchesDesc = (task.description || '').toLowerCase().includes(query);
        const matchesTags = task.tags?.some((t) => t.toLowerCase().includes(query));
        if (!matchesKey && !matchesTitle && !matchesDesc && !matchesTags) return false;
      }

      if (filters.selectedAssigneeId !== 'all' && !taskHasAssignee(task, filters.selectedAssigneeId)) {
        return false;
      }

      if (filters.onlyMyTasks && !taskHasAssignee(task, currentUser.id)) {
        return false;
      }

      if (filters.selectedPriority !== 'all' && task.priority !== filters.selectedPriority) {
        return false;
      }

      if (filters.selectedIssueTypes.length > 0 && !filters.selectedIssueTypes.includes(task.issueType)) {
        return false;
      }

      if (filters.selectedEpicId !== 'all' && task.epicId !== filters.selectedEpicId) {
        return false;
      }

      if (filters.onlyBlockedTasks) {
        const hasActiveBlocker = (task.dependencies || []).some((dep) => {
          if (dep.type !== 'is_blocked_by') return false;
          const blocker = tasks.find((t) => t.id === dep.targetTaskId);
          return blocker && !isTaskDone(currentBoard, blocker.statusId);
        });
        if (!hasActiveBlocker) return false;
      }

      return true;
    });
  }, [boardTasks, filters, currentUser.id, tasks]);

  // Helper to add activity log and persist to NeonDB
  const logActivity = (item: Omit<ActivityItem, 'id' | 'timestamp'>) => {
    const newLog: ActivityItem = {
      ...item,
      id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toISOString(),
    };
    setActivityLogs((prev) => [newLog, ...prev.slice(0, 49)]);
    api.createActivity(newLog).catch(console.error);
  };

  // Trigger Email Notification Alert and persist to NeonDB
  const triggerEmailAlert = (alertData: {
    triggerType: 'status_change' | 'mention';
    taskId: string;
    taskKey: string;
    taskTitle: string;
    recipientEmail: string;
    recipientName: string;
    senderName: string;
    subject: string;
    contentPreview: string;
    htmlBody: string;
  }) => {
    const newEmail: EmailNotification = {
      id: `em-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      ...alertData,
      status: 'delivered',
      timestamp: new Date().toISOString(),
      read: false,
    };

    setEmailNotifications((prev) => [newEmail, ...prev.slice(0, 49)]);
    setLastEmailAlertToast(newEmail);
    playSoundEvent('notification');
    api.createEmailNotification(newEmail).catch(console.error);

    setTimeout(() => {
      setLastEmailAlertToast((curr) => (curr?.id === newEmail.id ? null : curr));
    }, 5500);

    logActivity({
      type: 'email_alert_sent',
      taskId: alertData.taskId,
      taskKey: alertData.taskKey,
      taskTitle: alertData.taskTitle,
      memberId: currentUser.id,
      memberName: currentUser.name,
      details: `Disparou email para ${alertData.recipientName} (${alertData.recipientEmail}): "${alertData.subject}"`,
    });
  };

  const updateEmailSettings = (settings: Partial<EmailSettings>) => {
    setEmailSettings((prev) => {
      const next = { ...prev, ...settings };
      api.updateEmailSettings(next).catch(console.error);
      return next;
    });
  };

  const markEmailAsRead = (id: string) => {
    setEmailNotifications((prev) =>
      prev.map((e) => (e.id === id ? { ...e, read: true } : e))
    );
    api.markEmailAsRead(id).catch(console.error);
  };

  const markAllEmailsAsRead = () => {
    setEmailNotifications((prev) => prev.map((e) => ({ ...e, read: true })));
    api.markAllEmailsAsRead().catch(console.error);
  };

  const clearEmailHistory = () => {
    setEmailNotifications([]);
    api.clearEmailHistory().catch(console.error);
  };

  const deleteEmailNotification = (id: string) => {
    setEmailNotifications((prev) => prev.filter((e) => e.id !== id));
    api.deleteEmailNotification(id).catch(console.error);
  };

  const retryEmailNotification = async (id: string) => {
    await api.retryEmailNotification(id);
    setEmailNotifications((prev) =>
      prev.map((e) => (e.id === id ? { ...e, status: 'pending' as const } : e))
    );
  };

  const updateSoundPreferences = (updates: MemberPreferences) => {
    setSoundPreferences((prev) => {
      const next = { ...prev, ...updates };
      try {
        localStorage.setItem('brolabs_prefs', JSON.stringify(next));
      } catch {
        // sem storage — ok
      }
      return next;
    });
    api.updateMyPreferences(updates).catch(console.error);
  };

  const playSoundEvent = useCallback(
    (event: SoundEvent) => {
      if (soundPreferences.soundEnabled === false) return;
      const vol = soundPreferences.soundVolume ?? 0.5;
      const timbre = soundPreferences.soundEvent === 'digital' ? 'digital' : 'soft';
      playSound(event, vol, timbre);
    },
    [soundPreferences]
  );

  const clearEmailAlertToast = () => {
    setLastEmailAlertToast(null);
  };

  // Webhooks agora são disparados pelo servidor (S2, item 5): o PUT/POST de tasks
  // dispara os eventos no backend (webhook_logs com retry + whitelist anti-SSRF).

  // Create Task and persist to NeonDB
  const createTask = (taskData: {
    title: string;
    description: string;
    issueType: Task['issueType'];
    priority: Task['priority'];
    statusId: string;
    assigneeId?: string;
    assigneeIds?: string[];
    epicId?: string;
    parentId?: string;
    estimatedHours: number;
    storyPoints: number;
    dueDate: string;
    tags?: string[];
    sprintId?: string | null;
  }): Task => {
    const prefix = currentBoard.key || 'TASK';
    const existingNumbers = tasks
      .filter((t) => t.key.startsWith(`${prefix}-`))
      .map((t) => parseInt(t.key.replace(`${prefix}-`, ''), 10))
      .filter((n) => !isNaN(n));
    const nextNumber = existingNumbers.length > 0 ? Math.max(...existingNumbers) + 1 : 101;
    const taskKey = `${prefix}-${nextNumber}`;

    const assigneeIds = normalizeAssigneeIds(
      taskData.assigneeIds,
      taskData.assigneeId ? [taskData.assigneeId] : [currentUser.id]
    );

    const newTask: Task = {
      id: `task-${Date.now()}`,
      key: taskKey,
      boardId: currentBoard.id,
      title: taskData.title,
      description: taskData.description || '',
      issueType: taskData.issueType || 'task',
      priority: taskData.priority || 'medium',
      statusId: taskData.statusId || getTodoColumnId(currentBoard),
      assigneeId: assigneeIds[0] || currentUser.id,
      assigneeIds: assigneeIds.length ? assigneeIds : [currentUser.id],
      reporterId: currentUser.id,
      epicId: taskData.epicId,
      parentId: taskData.parentId || null,
      sprintId:
        taskData.sprintId !== undefined
          ? taskData.sprintId
          : sprintIdForNewTask(taskData.statusId || getTodoColumnId(currentBoard), activeSprint?.id),
      // Épico/História/Tarefa: estimativa vem só das sub-tarefas (apenas Bug aceita valor próprio)
      estimatedHours: hasManualEstimate(taskData.issueType || 'task') ? taskData.estimatedHours || 0 : 0,
      loggedHours: 0,
      storyPoints: taskData.storyPoints || 1,
      dueDate: taskData.dueDate || new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      subtasks: [],
      worklogs: [],
      comments: [],
      tags: taskData.tags || [],
      dependencies: [],
    };

    setTasks((prev) => [newTask, ...prev]);
    api.createTask(newTask).catch(console.error);

    logActivity({
      type: 'task_created',
      taskId: newTask.id,
      taskKey: newTask.key,
      taskTitle: newTask.title,
      memberId: currentUser.id,
      memberName: currentUser.name,
      details: hasManualEstimate(newTask.issueType)
        ? `Criou a tarefa com prioridade ${newTask.priority} e estimativa de ${newTask.estimatedHours}h`
        : `Criou a tarefa com prioridade ${newTask.priority} (estimativa calculada pelas sub-tarefas)`,
    });

    return newTask;
  };

  // Update Task and persist to NeonDB
  const updateTask = (taskId: string, updates: Partial<Task>) => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          const updated = {
            ...t,
            ...updates,
            updatedAt: new Date().toISOString(),
          };
          // Sincroniza lista e principal quando qualquer lado do assignee muda
          let payload: Partial<Task> = updates;
          if ('assigneeIds' in updates || 'assigneeId' in updates) {
            const ids = normalizeAssigneeIds(
              'assigneeIds' in updates ? updates.assigneeIds : undefined,
              'assigneeId' in updates && updates.assigneeId ? [updates.assigneeId] : t.assigneeIds
            );
            updated.assigneeIds = ids;
            updated.assigneeId = ids[0] || '';
            payload = { ...updates, assigneeIds: ids, assigneeId: updated.assigneeId };
          }
          api.updateTask(taskId, payload).catch(console.error);
          return updated;
        }
        return t;
      })
    );
  };

  const moveTaskToBoard = async (taskId: string, targetBoardId: string, targetStatusId: string) => {
    const movedTask = await api.moveTaskToBoard(taskId, targetBoardId, targetStatusId);
    setTasks((prev) =>
      prev.map((task) =>
        task.id === taskId
          ? movedTask
          : task.parentId === taskId
            ? { ...task, parentId: null }
            : task
      )
    );
    setArchivedTasks((prev) =>
      prev.map((task) => (task.parentId === taskId ? { ...task, parentId: null } : task))
    );
    setAttachmentsByTask((prev) => ({
      ...prev,
      [taskId]: (prev[taskId] || []).map((attachment) => ({ ...attachment, boardId: targetBoardId })),
    }));
    setCurrentBoardId(targetBoardId);
    return movedTask;
  };

  // Move task (Drag and drop or status select)
  const moveTask = (taskId: string, targetStatusId: string) => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.statusId === targetStatusId) return;

    const sourceCol = currentBoard.columns.find((c) => c.id === task.statusId);
    const targetCol = currentBoard.columns.find((c) => c.id === targetStatusId);
    const isMovedToDone = isTaskDone(currentBoard, targetStatusId);

    const nextSprintId = sprintIdForStatusChange(task, targetStatusId, activeSprint?.id);
    updateTask(
      taskId,
      nextSprintId === undefined ? { statusId: targetStatusId } : { statusId: targetStatusId, sprintId: nextSprintId }
    );

    // Som de desbloqueio (item 3.3): mover para coluna "done" destrava tarefas dependentes
    if (isMovedToDone) {
      const unblocked = tasks.some(
        (t) =>
          t.id !== taskId &&
          !isTaskDone(currentBoard, t.statusId) &&
          (t.dependencies || []).some((d) => d.type === 'is_blocked_by' && d.targetTaskId === taskId)
      );
      if (unblocked) playSoundEvent('unblocked');
    }

    logActivity({
      type: 'status_change',
      taskId: task.id,
      taskKey: task.key,
      taskTitle: task.title,
      memberId: currentUser.id,
      memberName: currentUser.name,
      details: `Moveu de "${sourceCol?.title || 'Anterior'}" para "${targetCol?.title || 'Novo'}"`,
    });

    if (emailSettings.enabled && emailSettings.notifyOnStatusChange) {
      const sourceTitle = sourceCol?.title || 'Backlog';
      const targetTitle = targetCol?.title || targetStatusId;
      const assignee = members.find((m) => m.id === task.assigneeId);
      const reporter = members.find((m) => m.id === task.reporterId);
      const recipient = (assignee && assignee.id !== currentUser.id) ? assignee : (reporter || assignee || currentUser);

      triggerEmailAlert({
        triggerType: 'status_change',
        taskId: task.id,
        taskKey: task.key,
        taskTitle: task.title,
        recipientEmail: recipient.email,
        recipientName: recipient.name,
        senderName: currentUser.name,
        subject: `[Brolabs Workflow] Status alterado: ${task.key} para "${targetTitle}"`,
        contentPreview: `${currentUser.name} moveu a tarefa ${task.key} de "${sourceTitle}" para "${targetTitle}".`,
        htmlBody: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
            <div style="background: linear-gradient(135deg, #4f46e5 0%, #3b82f6 100%); padding: 16px 20px; border-radius: 8px; color: #ffffff; margin-bottom: 20px;">
              <h2 style="margin: 0; font-size: 18px; font-weight: 700; letter-spacing: -0.02em;">Brolabs Workflow</h2>
              <p style="margin: 4px 0 0 0; font-size: 12px; opacity: 0.9;">Atualização Automática de Status</p>
            </div>
            
            <p style="font-size: 14px; color: #1e293b; margin-top: 0;">Olá <strong>${recipient.name}</strong>,</p>
            
            <p style="font-size: 14px; color: #334155; line-height: 1.5;">
              O status da tarefa <strong style="color: #4f46e5;">${task.key} - ${task.title}</strong> foi atualizado por <strong>${currentUser.name}</strong>.
            </p>
            
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #4f46e5; border-radius: 6px; padding: 16px; margin: 20px 0;">
              <div style="font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase; margin-bottom: 6px;">
                Transição de Fluxo de Trabalho
              </div>
              <div style="font-size: 15px; font-weight: 600; color: #0f172a;">
                <span style="color: #64748b; text-decoration: line-through;">${sourceTitle}</span> ➔ <span style="color: #10b981; font-weight: 700;">${targetTitle}</span>
              </div>
            </div>
          </div>
        `,
      });
    }

    if (isMovedToDone) {
      try {
        confetti({
          particleCount: 80,
          spread: 60,
          origin: { y: 0.6 },
          colors: ['#10b981', '#3b82f6', '#8b5cf6', '#f59e0b'],
        });
      } catch {
        // confetti fallback
      }
    }
  };

  // Delete Task and persist to NeonDB
  const deleteTask = (taskId: string) => {
    setTasks((prev) =>
      prev
        .filter((t) => t.id !== taskId)
        .map((t) => ({
          ...t,
          parentId: t.parentId === taskId ? null : t.parentId,
          dependencies: (t.dependencies || []).filter((d) => d.targetTaskId !== taskId),
        }))
    );
    setArchivedTasks((prev) =>
      prev
        .filter((t) => t.id !== taskId)
        .map((t) => (t.parentId === taskId ? { ...t, parentId: null } : t))
    );
    setAttachmentsByTask((prev) => {
      if (!(taskId in prev)) return prev;
      const next = { ...prev };
      delete next[taskId];
      return next;
    });
    api.deleteTask(taskId).catch(console.error);
    if (selectedTaskModalId === taskId) setSelectedTaskModalId(null);
    if (activeTimer?.taskId === taskId) setActiveTimer(null);
  };

  // Subtask management with NeonDB persistence
  const addSubtask = (taskId: string, title: string, estimatedHours = 1, assigneeIds?: string[]) => {
    const ids = normalizeAssigneeIds(assigneeIds, [currentUser.id]);
    const newSub: SubTask = {
      id: `sub-${Date.now()}`,
      taskId,
      title,
      completed: false,
      assigneeId: ids[0] || currentUser.id,
      assigneeIds: ids,
      estimatedHours,
      loggedHours: 0,
    };

    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          const updatedSubtasks = [...t.subtasks, newSub];
          api.updateTask(taskId, { subtasks: updatedSubtasks }).catch(console.error);
          return {
            ...t,
            subtasks: updatedSubtasks,
            updatedAt: new Date().toISOString(),
          };
        }
        return t;
      })
    );

    const task = tasks.find((t) => t.id === taskId);
    if (task) {
      logActivity({
        type: 'subtask_added',
        taskId: task.id,
        taskKey: task.key,
        taskTitle: task.title,
        memberId: currentUser.id,
        memberName: currentUser.name,
        details: `Adicionou sub-tarefa: "${title}" (${estimatedHours}h)`,
      });
    }
  };

  const toggleSubtask = (taskId: string, subtaskId: string) => {
    const task = tasks.find((t) => t.id === taskId);
    const sub = task?.subtasks.find((s) => s.id === subtaskId);

    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          const updatedSubtasks = t.subtasks.map((s) => {
            if (s.id === subtaskId) {
              const isCompleting = !s.completed;
              // When completing: auto-assign loggedHours if not already set
              // When reopening: reset loggedHours to 0 if it was auto-assigned
              const wasAutoAssigned = s.loggedHours === s.estimatedHours && s.loggedHours > 0;
              return {
                ...s,
                completed: isCompleting,
                loggedHours: isCompleting && s.loggedHours === 0 ? s.estimatedHours : (!isCompleting && wasAutoAssigned ? 0 : s.loggedHours),
              };
            }
            return s;
          });

          const updatedTask = {
            ...t,
            subtasks: updatedSubtasks,
            updatedAt: new Date().toISOString(),
          };

          // As horas da sub-tarefa ficam em `subtask.loggedHours` (é dali que o Realizado
          // é calculado). O worklog abaixo é só histórico (source 'subtask') e NÃO soma
          // em `task.loggedHours` — que guarda apenas horas lançadas manualmente.
          const updatedSubtask = updatedSubtasks.find((s) => s.id === subtaskId);
          let updatedWorklogs = t.worklogs;
          if (updatedSubtask && updatedSubtask.completed && sub && !sub.completed) {
            const newLog: WorkLog = {
              id: `wl-${Date.now()}`,
              taskId,
              memberId: currentUser.id,
              hours: Number((updatedSubtask.loggedHours || 0).toFixed(1)),
              date: new Date().toISOString().split('T')[0],
              comment: `Sub-tarefa concluída: ${sub.title}`,
              createdAt: new Date().toISOString(),
              source: 'subtask',
              subtaskId,
            };
            updatedWorklogs = [newLog, ...t.worklogs];
          } else if (updatedSubtask && !updatedSubtask.completed && sub?.completed) {
            // Reabriu: remove o registro automático daquela sub-tarefa
            updatedWorklogs = t.worklogs.filter((wl) => !(wl.source === 'subtask' && wl.subtaskId === subtaskId));
          }

          if (updatedWorklogs !== t.worklogs) {
            api.updateTask(taskId, { subtasks: updatedSubtasks, worklogs: updatedWorklogs }).catch(console.error);
            return { ...updatedTask, worklogs: updatedWorklogs };
          }

          api.updateTask(taskId, { subtasks: updatedSubtasks }).catch(console.error);
          return updatedTask;
        }
        return t;
      })
    );

    if (task && sub) {
      const newSub = task.subtasks.find((s) => s.id === subtaskId);
      const isNowCompleting = newSub && newSub.completed && !sub.completed;
      logActivity({
        type: 'subtask_toggled',
        taskId: task.id,
        taskKey: task.key,
        taskTitle: task.title,
        memberId: currentUser.id,
        memberName: currentUser.name,
        details: `${sub.completed ? 'Reabriu' : 'Concluiu'} sub-tarefa: "${sub.title}"${isNowCompleting ? ` (${sub.estimatedHours}h registradas automaticamente)` : ''}`,
      });
    }
  };

  const deleteSubtask = (taskId: string, subtaskId: string) => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          const updatedSubtasks = t.subtasks.filter((s) => s.id !== subtaskId);
          api.updateTask(taskId, { subtasks: updatedSubtasks }).catch(console.error);
          return {
            ...t,
            subtasks: updatedSubtasks,
            updatedAt: new Date().toISOString(),
          };
        }
        return t;
      })
    );
  };

  const reorderSubtasks = (taskId: string, sourceIndex: number, destinationIndex: number) => {
    if (sourceIndex === destinationIndex) return;
    let targetTaskTitle = '';
    let targetTaskKey = '';
    let movedSubtaskTitle = '';

    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          const list = [...t.subtasks];
          if (
            sourceIndex < 0 ||
            sourceIndex >= list.length ||
            destinationIndex < 0 ||
            destinationIndex >= list.length
          ) {
            return t;
          }
          const [movedItem] = list.splice(sourceIndex, 1);
          movedSubtaskTitle = movedItem.title;
          targetTaskTitle = t.title;
          targetTaskKey = t.key;
          list.splice(destinationIndex, 0, movedItem);
          api.updateTask(taskId, { subtasks: list }).catch(console.error);
          return {
            ...t,
            subtasks: list,
            updatedAt: new Date().toISOString(),
          };
        }
        return t;
      })
    );

    if (targetTaskTitle) {
      logActivity({
        type: 'subtask_reordered',
        taskId,
        taskKey: targetTaskKey,
        taskTitle: targetTaskTitle,
        memberId: currentUser.id,
        memberName: currentUser.name,
        details: `Reordenou hierarquia: "${movedSubtaskTitle}" movida para a posição #${destinationIndex + 1}`,
      });
    }
  };

  // Task Dependencies & Blockers management with NeonDB persistence
  const addDependency = (sourceTaskId: string, targetTaskId: string, type: DependencyType) => {
    if (sourceTaskId === targetTaskId) return;

    const sourceTask = tasks.find((t) => t.id === sourceTaskId);
    const targetTask = tasks.find((t) => t.id === targetTaskId);
    if (!sourceTask || !targetTask) return;

    const existingSrc = (sourceTask.dependencies || []).find((d) => d.targetTaskId === targetTaskId);
    if (existingSrc && existingSrc.type === type) return;

    const reciprocalType: DependencyType = type === 'blocks' ? 'is_blocked_by' : 'blocks';
    const now = new Date().toISOString();

    const newSrcDeps = [
      ...(sourceTask.dependencies || []).filter((d) => d.targetTaskId !== targetTaskId),
      {
        id: `dep-${Date.now()}-src`,
        targetTaskId,
        type,
        createdAt: now,
      },
    ];

    const newTgtDeps = [
      ...(targetTask.dependencies || []).filter((d) => d.targetTaskId !== sourceTaskId),
      {
        id: `dep-${Date.now()}-tgt`,
        targetTaskId: sourceTaskId,
        type: reciprocalType,
        createdAt: now,
      },
    ];

    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === sourceTaskId) {
          return { ...t, dependencies: newSrcDeps, updatedAt: now };
        }
        if (t.id === targetTaskId) {
          return { ...t, dependencies: newTgtDeps, updatedAt: now };
        }
        return t;
      })
    );

    api.updateTask(sourceTaskId, { dependencies: newSrcDeps }).catch(console.error);
    api.updateTask(targetTaskId, { dependencies: newTgtDeps }).catch(console.error);

    const relDescription =
      type === 'blocks'
        ? `${sourceTask.key} bloqueia ${targetTask.key}`
        : `${sourceTask.key} é bloqueada por ${targetTask.key}`;

    logActivity({
      type: 'dependency_linked',
      taskId: sourceTask.id,
      taskKey: sourceTask.key,
      taskTitle: sourceTask.title,
      memberId: currentUser.id,
      memberName: currentUser.name,
      details: `Vínculo de dependência adicionado: ${relDescription}`,
    });
  };

  const removeDependency = (taskId: string, targetTaskId: string) => {
    const taskA = tasks.find((t) => t.id === taskId);
    const taskB = tasks.find((t) => t.id === targetTaskId);
    const now = new Date().toISOString();

    const newADeps = (taskA?.dependencies || []).filter((d) => d.targetTaskId !== targetTaskId);
    const newBDeps = (taskB?.dependencies || []).filter((d) => d.targetTaskId !== taskId);

    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          return { ...t, dependencies: newADeps, updatedAt: now };
        }
        if (t.id === targetTaskId) {
          return { ...t, dependencies: newBDeps, updatedAt: now };
        }
        return t;
      })
    );

    api.updateTask(taskId, { dependencies: newADeps }).catch(console.error);
    api.updateTask(targetTaskId, { dependencies: newBDeps }).catch(console.error);

    if (taskA && taskB) {
      logActivity({
        type: 'dependency_unlinked',
        taskId: taskA.id,
        taskKey: taskA.key,
        taskTitle: taskA.title,
        memberId: currentUser.id,
        memberName: currentUser.name,
        details: `Removeu vínculo de dependência entre ${taskA.key} e ${taskB.key}`,
      });
    }
  };

  // Add worklog (Estimadas x Realizadas) and persist to NeonDB
  const addWorklog = (taskId: string, hours: number, date: string, comment: string) => {
    const newLog: WorkLog = {
      id: `wl-${Date.now()}`,
      taskId,
      memberId: currentUser.id,
      hours: Number(hours.toFixed(1)),
      date: date || new Date().toISOString().split('T')[0],
      comment: comment || 'Apontamento de desenvolvimento',
      createdAt: new Date().toISOString(),
      source: 'manual',
    };

    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          const newLogged = Number((t.loggedHours + hours).toFixed(1));
          const updatedWorklogs = [newLog, ...t.worklogs];
          api.updateTask(taskId, { loggedHours: newLogged, worklogs: updatedWorklogs }).catch(console.error);
          return {
            ...t,
            loggedHours: newLogged,
            worklogs: updatedWorklogs,
            updatedAt: new Date().toISOString(),
          };
        }
        return t;
      })
    );

    const task = tasks.find((t) => t.id === taskId);
    if (task) {
      const totalLoggedNow = Number((task.loggedHours + hours).toFixed(1));
      const { estimatedHours, loggedHours } = getTaskHours({ ...task, loggedHours: totalLoggedNow });
      logActivity({
        type: 'worklog_added',
        taskId: task.id,
        taskKey: task.key,
        taskTitle: task.title,
        memberId: currentUser.id,
        memberName: currentUser.name,
        details: `Registrou ${hours}h (${newLog.comment}). Total na tarefa: ${loggedHours}h / ${estimatedHours}h`,
      });
    }
  };

  // Add Comment and persist to NeonDB
  const addComment = (taskId: string, text: string) => {
    if (!text.trim()) return;
    const newComment: TaskComment = {
      id: `c-${Date.now()}`,
      taskId,
      authorId: currentUser.id,
      text: text.trim(),
      createdAt: new Date().toISOString(),
    };

    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          const updatedComments = [...t.comments, newComment];
          api.updateTask(taskId, { comments: updatedComments }).catch(console.error);
          return {
            ...t,
            comments: updatedComments,
            updatedAt: new Date().toISOString(),
          };
        }
        return t;
      })
    );

    const task = tasks.find((t) => t.id === taskId);
    if (task) {
      logActivity({
        type: 'comment_added',
        taskId: task.id,
        taskKey: task.key,
        taskTitle: task.title,
        memberId: currentUser.id,
        memberName: currentUser.name,
        details: `Comentou: "${text.substring(0, 40)}${text.length > 40 ? '...' : ''}"`,
      });

      if (emailSettings.enabled && emailSettings.notifyOnMentions) {
        const mentionMatches = text.match(/@([a-zA-Z0-9_\u00C0-\u00FF.-]+)/g) || [];
        const recipientsToNotify = new Map<string, Member>();

        mentionMatches.forEach((m) => {
          const query = m.replace('@', '').toLowerCase();
          if (['todos', 'equipe', 'time', 'all', 'squad'].includes(query)) {
            members.forEach((mem) => {
              if (mem.id !== currentUser.id) {
                recipientsToNotify.set(mem.id, mem);
              }
            });
          } else {
            const found = members.find((mem) => {
              const firstName = mem.name.split(' ')[0].toLowerCase();
              const fullName = mem.name.toLowerCase();
              const emailPrefix = mem.email.split('@')[0].toLowerCase();
              return (
                firstName.includes(query) ||
                query.includes(firstName) ||
                fullName.includes(query) ||
                emailPrefix.includes(query)
              );
            });
            if (found) {
              recipientsToNotify.set(found.id, found);
            }
          }
        });

        if (mentionMatches.length > 0 && recipientsToNotify.size === 0) {
          const assignee = members.find((m) => m.id === task.assigneeId);
          if (assignee && assignee.id !== currentUser.id) {
            recipientsToNotify.set(assignee.id, assignee);
          } else if (members[1]) {
            recipientsToNotify.set(members[1].id, members[1]);
          }
        }

        recipientsToNotify.forEach((targetMember) => {
          triggerEmailAlert({
            triggerType: 'mention',
            taskId: task.id,
            taskKey: task.key,
            taskTitle: task.title,
            recipientEmail: targetMember.email,
            recipientName: targetMember.name,
            senderName: currentUser.name,
            subject: `[Brolabs Workflow] ${currentUser.name} mencionou você na tarefa ${task.key}`,
            contentPreview: `${currentUser.name} mencionou você: "${text.substring(0, 85)}${text.length > 85 ? '...' : ''}"`,
            htmlBody: `
              <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
                <div style="background: linear-gradient(135deg, #6366f1 0%, #4f46e5 100%); padding: 16px 20px; border-radius: 8px; color: #ffffff; margin-bottom: 20px;">
                  <h2 style="margin: 0; font-size: 18px; font-weight: 700; letter-spacing: -0.02em;">Brolabs Workflow</h2>
                  <p style="margin: 4px 0 0 0; font-size: 12px; opacity: 0.9;">Alerta de Menção (@) em Comentário</p>
                </div>
                
                <p style="font-size: 14px; color: #1e293b; margin-top: 0;">Olá <strong>${targetMember.name}</strong>,</p>
                
                <p style="font-size: 14px; color: #334155; line-height: 1.5;">
                  <strong>${currentUser.name}</strong> mencionou você em um comentário da tarefa <strong style="color: #4f46e5;">${task.key} - ${task.title}</strong>:
                </p>
                
                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #6366f1; border-radius: 6px; padding: 16px; margin: 20px 0;">
                  <p style="margin: 0; font-size: 14px; color: #1e293b; font-style: italic; white-space: pre-wrap;">"${text}"</p>
                </div>
              </div>
            `,
          });
        });
      }
    }
  };

  // Board operations and persistence to NeonDB
  const createBoard = (boardData: { name: string; key: string; description: string; sprintName: string }) => {
    const newBoard: Board = {
      id: `board-${Date.now()}`,
      key: boardData.key.toUpperCase(),
      name: boardData.name,
      description: boardData.description,
      sprintName: boardData.sprintName || 'Sprint 1',
      sprintGoal: 'Metas e entregas principais da iteração',
      sprintStartDate: new Date().toISOString().split('T')[0],
      sprintEndDate: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
      columns: [
        { id: 'col-backlog', title: 'Backlog', order: 0, wipLimit: 20, accentColor: '#64748b' },
        { id: 'col-todo', title: 'A Fazer', order: 1, wipLimit: 10, accentColor: '#3b82f6' },
        { id: 'col-inprogress', title: 'Em Andamento', order: 2, wipLimit: 6, accentColor: '#eab308' },
        { id: 'col-review', title: 'Code Review / QA', order: 3, wipLimit: 4, accentColor: '#8b5cf6' },
        { id: 'col-done', title: 'Concluído', order: 4, accentColor: '#10b981', isDone: true },
      ],
      epics: [],
    };

    setBoards((prev) => [...prev, newBoard]);
    setSprints((prev) => [
      ...prev,
      {
        id: `sprint-${newBoard.id}`,
        boardId: newBoard.id,
        name: newBoard.sprintName,
        goal: newBoard.sprintGoal,
        startDate: newBoard.sprintStartDate,
        endDate: newBoard.sprintEndDate,
        status: 'active',
        createdAt: new Date().toISOString(),
        completedAt: null,
      },
    ]);
    setCurrentBoardId(newBoard.id);
    api.createBoard(newBoard).catch(console.error);
  };

  const updateBoard = (boardId: string, updates: Partial<Board>) => {
    setBoards((prev) =>
      prev.map((b) => {
        if (b.id === boardId) {
          const updated = { ...b, ...updates };
          api.updateBoard(boardId, updates).catch(console.error);
          return updated;
        }
        return b;
      })
    );
  };

  const deleteBoard = async (boardId: string) => {
    // Sem quadros a UI cai na tela "Nenhum quadro disponível", sem como criar outro
    const remaining = boards.filter((b) => b.id !== boardId);
    if (remaining.length === 0) {
      throw new Error('Não é possível excluir o único quadro disponível. Crie outro quadro antes.');
    }
    await api.deleteBoard(boardId);

    setBoards(remaining);
    setTasks((prev) => prev.filter((t) => t.boardId !== boardId));
    setSprints((prev) => prev.filter((s) => s.boardId !== boardId));
    setMyPermissions((prev) => {
      const { [boardId]: _removed, ...rest } = prev;
      return rest;
    });
    if (activeTimer && tasks.some((t) => t.id === activeTimer.taskId && t.boardId === boardId)) {
      setActiveTimer(null);
    }
    if (currentBoardId === boardId) {
      setIsBoardSettingsOpen(false);
      setCurrentBoardId(remaining[0].id);
    }
  };

  // --- Sprints --- //

  /** Espelha a sprint ativa nos campos legados do board (Navbar, dashboards). */
  const mirrorActiveSprintOnBoard = (boardId: string, sprint: Sprint | null) => {
    setBoards((prev) =>
      prev.map((b) =>
        b.id === boardId
          ? {
              ...b,
              sprintName: sprint?.name || '',
              sprintGoal: sprint?.goal || '',
              sprintStartDate: sprint?.startDate || '',
              sprintEndDate: sprint?.endDate || '',
            }
          : b
      )
    );
  };

  const mergeTasksFromServer = (updated: Task[]) => {
    if (!updated.length) return;
    const byId = new Map(updated.map((t) => [t.id, t]));
    setTasks((prev) => prev.map((t) => byId.get(t.id) || t));
  };

  const replaceSprint = (sprint: Sprint) => {
    setSprints((prev) => prev.map((s) => (s.id === sprint.id ? sprint : s)));
  };

  const createSprint = async (data: { name: string; goal: string; startDate: string; endDate: string }) => {
    const boardId = currentBoard.id;
    const created = await api.createSprint(boardId, { id: `sprint-${Date.now()}`, ...data });
    setSprints((prev) => [...prev, created]);
    return created;
  };

  const updateSprint = async (
    sprintId: string,
    updates: Partial<Pick<Sprint, 'name' | 'goal' | 'startDate' | 'endDate'>>
  ) => {
    const boardId = currentBoard.id;
    const updated = await api.updateSprint(boardId, sprintId, updates);
    replaceSprint(updated);
    if (updated.status === 'active') mirrorActiveSprintOnBoard(boardId, updated);
  };

  const deleteSprint = async (sprintId: string) => {
    const res = await api.deleteSprint(currentBoard.id, sprintId);
    setSprints((prev) => prev.filter((s) => s.id !== sprintId));
    mergeTasksFromServer(res.tasks || []);
  };

  const startSprint = async (sprintId: string) => {
    const boardId = currentBoard.id;
    const res = await api.startSprint(boardId, sprintId);
    replaceSprint(res.sprint);
    mergeTasksFromServer(res.tasks || []);
    mirrorActiveSprintOnBoard(boardId, res.sprint);
  };

  const completeSprint = async (sprintId: string, moveToSprintId: string | null) => {
    const boardId = currentBoard.id;
    const res = await api.completeSprint(boardId, sprintId, moveToSprintId);
    replaceSprint(res.sprint);
    mergeTasksFromServer(res.tasks || []);
    mirrorActiveSprintOnBoard(boardId, null);
    return { doneCount: res.doneCount, carriedOverCount: res.carriedOverCount };
  };

  const moveTaskToSprint = (taskId: string, sprintId: string | null) => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    const target = sprintId ? sprints.find((s) => s.id === sprintId) : undefined;
    const isActive = Boolean(target && target.status === 'active');
    // Sprint ativa: sai da coluna Backlog; planejada ou backlog: volta para a coluna Backlog
    const statusId = isActive
      ? task.statusId === BACKLOG_COLUMN_ID
        ? getTodoColumnId(currentBoard)
        : task.statusId
      : BACKLOG_COLUMN_ID;
    updateTask(taskId, statusId === task.statusId ? { sprintId } : { sprintId, statusId });
    logActivity({
      type: 'task_updated',
      taskId: task.id,
      taskKey: task.key,
      taskTitle: task.title,
      memberId: currentUser.id,
      memberName: currentUser.name,
      details: target ? `Moveu para a sprint "${target.name}"` : 'Moveu para o backlog',
    });
  };

  // Board columns (item 1.1) — lock otimista via boards.version
  const applyColumnsResult = (boardId: string, columns: Board['columns'], version: number) => {
    setBoards((prev) => prev.map((b) => (b.id === boardId ? { ...b, columns, version } : b)));
  };

  const addColumn = async (data: {
    title: string;
    accentColor?: string;
    wipLimit?: number | null;
    isDone?: boolean;
  }) => {
    try {
      const res = await api.createColumn(currentBoard.id, { ...data, version: currentBoard.version ?? 1 });
      applyColumnsResult(currentBoard.id, res.columns, res.version);
    } catch (err: any) {
      console.error(err);
      alert(err?.message || 'Falha ao criar coluna');
      throw err;
    }
  };

  const updateColumn = async (
    columnId: string,
    data: { title?: string; accentColor?: string; wipLimit?: number | null; isDone?: boolean; hidden?: boolean }
  ) => {
    try {
      const res = await api.updateColumn(currentBoard.id, columnId, {
        ...data,
        version: currentBoard.version ?? 1,
      });
      applyColumnsResult(currentBoard.id, res.columns, res.version);
    } catch (err: any) {
      console.error(err);
      alert(err?.message || 'Falha ao atualizar coluna');
      throw err;
    }
  };

  const reorderColumns = async (order: string[]) => {
    try {
      const res = await api.reorderColumns(currentBoard.id, order, currentBoard.version ?? 1);
      applyColumnsResult(currentBoard.id, res.columns, res.version);
    } catch (err: any) {
      console.error(err);
      alert(err?.message || 'Falha ao reordenar colunas');
      throw err;
    }
  };

  const deleteColumn = async (columnId: string, reassignTo?: string) => {
    try {
      const res = await api.deleteColumn(currentBoard.id, columnId, currentBoard.version ?? 1, reassignTo);
      applyColumnsResult(currentBoard.id, res.columns, res.version);
    } catch (err: any) {
      console.error(err);
      alert(err?.message || 'Falha ao remover coluna');
      throw err;
    }
  };

  // Task archive (item 1.5)
  const fetchArchivedTasks = async () => {
    try {
      setIsArchivedTasksLoading(true);
      const list = await api.getArchivedTasks(currentBoard.id);
      setArchivedTasks(list);
    } catch (err) {
      console.error('Falha ao carregar tarefas arquivadas:', err);
    } finally {
      setIsArchivedTasksLoading(false);
    }
  };

  const archiveTask = async (taskId: string, force = false): Promise<void> => {
    const task = tasks.find((t) => t.id === taskId);
    try {
      const res = await api.archiveTask(taskId, force);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      setArchivedTasks((prev) => [res.task, ...prev]);
      if (selectedTaskModalId === taskId) setSelectedTaskModalId(null);
      if (activeTimer?.taskId === taskId) setActiveTimer(null);
      if (task) {
        logActivity({
          type: 'status_change',
          taskId: task.id,
          taskKey: task.key,
          taskTitle: task.title,
          memberId: currentUser.id,
          memberName: currentUser.name,
          details: `Arquivou a tarefa ${task.key}${force ? ' (forçado — bloqueios removidos)' : ''}`,
        });
      }
    } catch (err: any) {
      if (err?.status === 409 && err?.blockingTaskIds?.length > 0 && !force) {
        const keys = err.blockingTaskIds
          .map((id: string) => tasks.find((t) => t.id === id)?.key || id)
          .join(', ');
        if (
          confirm(
            `Esta tarefa bloqueia outras tarefas ativas (${keys}). Arquivar mesmo assim e remover os bloqueios?`
          )
        ) {
          return archiveTask(taskId, true);
        }
        throw err;
      }
      console.error('Falha ao arquivar tarefa:', err);
      alert(err?.message || 'Falha ao arquivar tarefa');
      throw err;
    }
  };

  const unarchiveTask = async (taskId: string): Promise<void> => {
    try {
      const res = await api.unarchiveTask(taskId);
      setArchivedTasks((prev) => prev.filter((t) => t.id !== taskId));
      setTasks((prev) => [res.task, ...prev]);
    } catch (err: any) {
      console.error('Falha ao restaurar tarefa:', err);
      alert('Falha ao restaurar tarefa');
      throw err;
    }
  };

  // Task attachments (item 2.1)
  const fetchTaskAttachments = async (taskId: string): Promise<void> => {
    try {
      setIsAttachmentsLoading(true);
      const attachments = await api.getTaskAttachments(taskId);
      setAttachmentsByTask((prev) => ({ ...prev, [taskId]: attachments }));
    } catch (err) {
      console.error('Falha ao carregar anexos:', err);
    } finally {
      setIsAttachmentsLoading(false);
    }
  };

  const uploadTaskAttachment = async (
    taskId: string,
    file: File,
    onProgress?: (pct: number) => void
  ): Promise<void> => {
    const attachment = await api.uploadTaskAttachment(taskId, file, onProgress);
    setAttachmentsByTask((prev) => ({
      ...prev,
      [taskId]: [attachment, ...(prev[taskId] || [])],
    }));
  };

  const deleteTaskAttachment = async (taskId: string, attachmentId: string): Promise<void> => {
    await api.deleteTaskAttachment(taskId, attachmentId);
    setAttachmentsByTask((prev) => ({
      ...prev,
      [taskId]: (prev[taskId] || []).filter((a) => a.id !== attachmentId),
    }));
  };

  // Members and persistence to NeonDB
  const addMember = (memberData: Omit<Member, 'id'>) => {
    const newMember: Member = {
      ...memberData,
      id: `mem-${Date.now()}`,
    };
    setMembers((prev) => [...prev, newMember]);
    api.createMember(newMember).catch(console.error);
  };

  const updateMember = (memberId: string, updates: Partial<Member>) => {
    setMembers((prev) =>
      prev.map((m) => {
        if (m.id === memberId) {
          const updated = { ...m, ...updates };
          api.updateMember(memberId, updates).catch(console.error);
          return updated;
        }
        return m;
      })
    );
  };

  const upsertMemberLocal = (member: Member) => {
    setMembers((prev) => {
      const exists = prev.some((m) => m.id === member.id);
      const next = exists ? prev.map((m) => (m.id === member.id ? { ...m, ...member } : m)) : [...prev, member];
      return next.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    });
  };

  const removeMemberLocal = (memberId: string) => {
    setMembers((prev) => prev.filter((m) => m.id !== memberId));
  };

  // Integrations and persistence to NeonDB
  const updateIntegrationConfig = (platform: IntegrationPlatform, updates: Partial<IntegrationConfig>) => {
    setIntegrations((prev) =>
      prev.map((item) => {
        if (item.id === platform) {
          const updated = { ...item, ...updates };
          api.updateIntegration(platform, updates).catch(console.error);
          return updated;
        }
        return item;
      })
    );
  };

  const sendTestWebhook = async (platform: IntegrationPlatform): Promise<boolean> => {
    const target = integrations.find((i) => i.id === platform);
    if (!target) return false;

    try {
      const result = await api.testWebhook(platform);
      if (result.log) setWebhookLogs((prev) => [result.log as WebhookLog, ...prev.slice(0, 49)]);
      if (result.integration) {
        setIntegrations((prev) =>
          prev.map((i) =>
            i.id === platform
              ? {
                  ...i,
                  lastTestedAt: result.integration!.lastTestedAt,
                  lastTestStatus: result.integration!.lastTestStatus,
                }
              : i
          )
        );
      }

      logActivity({
        type: 'webhook_dispatched',
        taskId: 'system',
        taskKey: 'INTEG',
        taskTitle: `Disparo de teste ${target.name}`,
        memberId: currentUser.id,
        memberName: currentUser.name,
        details: `Ping de teste para ${target.name} (${target.channelName}): ${
          result.success ? 'entregue' : `falhou (${result.error || 'erro'})`
        }`,
      });

      return result.success;
    } catch (err) {
      console.error('Teste de webhook falhou:', err);
      return false;
    }
  };

  // ---------------------- To-Do do dia (item 2.4) ---------------------- //

  const todayISO = () => new Date().toISOString().slice(0, 10);

  const fetchDailyTodos = useCallback(async (date?: string) => {
    setIsTodosLoading(true);
    try {
      const data = await api.getDailyTodos(date || todayISO());
      setDailyTodos(data.todos || []);
      setTodoSuggestions(data.suggested || []);
    } catch (err) {
      console.error('Falha ao carregar To-Do do dia:', err);
    } finally {
      setIsTodosLoading(false);
    }
  }, []);

  const createDailyTodo = async (input: { title: string; dueDate?: string; boardId?: string }) => {
    const todo = await api.createDailyTodo({ ...input, boardId: input.boardId || currentBoardId });
    setDailyTodos((prev) => [...prev, todo]);
    return todo;
  };

  const toggleDailyTodo = (id: string, done: boolean) => {
    const prev = dailyTodos;
    setDailyTodos((list) => list.map((t) => (t.id === id ? { ...t, done } : t)));
    api.updateDailyTodo(id, { done }).catch((err) => {
      console.error(err);
      setDailyTodos(prev); // uncheck otimista em caso de falha
    });
  };

  const updateDailyTodo = async (id: string, updates: { title?: string; dueDate?: string; position?: number }) => {
    const todo = await api.updateDailyTodo(id, updates);
    setDailyTodos((list) => list.map((t) => (t.id === id ? todo : t)));
  };

  const deleteDailyTodo = (id: string) => {
    const prev = dailyTodos;
    setDailyTodos((list) => list.filter((t) => t.id !== id));
    api.deleteDailyTodo(id).catch((err) => {
      console.error(err);
      setDailyTodos(prev);
    });
  };

  const createTodoFromTask = async (taskId: string) => {
    const todo = await api.createTodoFromTask(taskId);
    setDailyTodos((prev) => [...prev, todo]);
    setTodoSuggestions((prev) => prev.filter((s) => s.id !== taskId));
    return todo;
  };

  // ---------------------- Notas + IA (item 4.1) ---------------------- //

  const fetchNotes = useCallback(async (boardId: string) => {
    setIsNotesLoading(true);
    try {
      const list = await api.getNotes(boardId);
      setNotes(list);
    } catch (err) {
      console.error('Falha ao carregar notas:', err);
    } finally {
      setIsNotesLoading(false);
    }
  }, []);

  const createNote = async (input: { title?: string; content?: string }) => {
    const note = await api.createNote({ ...input, boardId: currentBoardId });
    setNotes((prev) => [note, ...prev]);
    return note;
  };

  const updateNote = async (id: string, updates: { title?: string; content?: string; pinned?: boolean }) => {
    const updated = await api.updateNote(id, updates);
    setNotes((prev) => prev.map((n) => (n.id === id ? updated : n)));
    return updated;
  };

  const deleteNote = (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
    api.deleteNote(id).catch((err) => {
      console.error(err);
      fetchNotes(currentBoardId); // re-sincroniza em caso de falha
    });
  };

  const createNoteFromSprint = async () => {
    const note = await api.createNoteFromSprint(currentBoardId);
    setNotes((prev) => [note, ...prev]);
    return note;
  };

  const runNoteAi = (id: string, action: NoteAiAction) => api.runNoteAi(id, action);
  const runTaskAi = (id: string) => api.runTaskAi(id);

  // ---------------------- Etiquetas globais (item 2.2) ---------------------- //

  const fetchTags = useCallback(async () => {
    try {
      const list = await api.getTags();
      setTagCatalog(list);
    } catch (err) {
      console.error('Falha ao carregar etiquetas:', err);
    }
  }, []);

  const createTag = async (input: { name: string; color?: string }) => {
    const tag = await api.createTag(input);
    await fetchTags();
    return tag;
  };

  const updateTag = async (id: string, input: { name?: string; color?: string }) => {
    const oldName = tagCatalog.find((t) => t.id === id)?.name;
    const { tag } = await api.updateTag(id, input);

    // Rename propaga localmente para os chips mudarem no board sem refetch
    if (oldName && input.name && input.name !== oldName) {
      const oldKey = oldName.toLowerCase();
      const newName = input.name;
      setTasks((prev) =>
        prev.map((t) => {
          if (!Array.isArray(t.tags) || !t.tags.some((x) => String(x).toLowerCase() === oldKey)) return t;
          const mapped = t.tags.map((x) => (String(x).toLowerCase() === oldKey ? newName : String(x)));
          return { ...t, tags: Array.from(new Set(mapped)) };
        })
      );
    }
    await fetchTags();
    return tag;
  };

  const deleteTag = async (id: string, removeFromTasks = false) => {
    const oldName = tagCatalog.find((t) => t.id === id)?.name;
    const result = await api.deleteTag(id, removeFromTasks);
    if (removeFromTasks && oldName) {
      const key = oldName.toLowerCase();
      setTasks((prev) =>
        prev.map((t) =>
          Array.isArray(t.tags) && t.tags.some((x) => String(x).toLowerCase() === key)
            ? { ...t, tags: t.tags.filter((x) => String(x).toLowerCase() !== key) }
            : t
        )
      );
    }
    await fetchTags();
    return result;
  };

  const colorForTag = useCallback(
    (name: string): string => {
      const key = String(name || '').toLowerCase();
      const hit = tagCatalog.find((t) => t.name.toLowerCase() === key && !t.orphan);
      return hit?.color || '#64748b';
    },
    [tagCatalog]
  );

  // Real-time Timer
  const startTimer = (taskId: string) => {
    setActiveTimer({
      taskId,
      startTime: Date.now(),
      elapsedSeconds: 0,
      isRunning: true,
    });
  };

  const pauseTimer = () => {
    setActiveTimer((prev) => (prev ? { ...prev, isRunning: false } : null));
  };

  const resumeTimer = () => {
    setActiveTimer((prev) => (prev ? { ...prev, isRunning: true } : null));
  };

  const stopTimer = () => {
    setActiveTimer(null);
    playSoundEvent('timer');
  };

  const stopTimerAndLogWork = (comment?: string) => {
    if (!activeTimer) return;
    const hoursSpent = Math.max(0.1, Number((activeTimer.elapsedSeconds / 3600).toFixed(2)));
    addWorklog(
      activeTimer.taskId,
      hoursSpent,
      new Date().toISOString().split('T')[0],
      comment || `Sessão cronometrada em tempo real (${Math.floor(activeTimer.elapsedSeconds / 60)} min)`
    );
    setActiveTimer(null);
    playSoundEvent('timer');
  };

  // Reset / Seed directly in NeonDB database
  const resetToDemoData = async () => {
    try {
      setIsLoading(true);
      await api.resetDatabase();
      await fetchDbData();
      setActiveTimer(null);
      setSelectedTaskModalId(null);
    } catch (err) {
      console.error('Falha ao resetar banco de dados:', err);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AgileContext.Provider
      value={{
        boards,
        currentBoardId,
        currentBoard,
        tasks,
        boardTasks,
        filteredBoardTasks,
        sprints,
        boardSprints,
        activeSprint,
        members,
        currentUser,
        activityLogs,
        integrations,
        webhookLogs,
        currentView,
        filters,
        activeTimer,
        selectedTaskModalId,
        isCreateModalOpen,
        isShortcutsModalOpen,
        isCommandPaletteOpen,
        isBoardSettingsOpen,
        isTagsManagerOpen,
        isTaskArchiveOpen,
        archivedTasks,
        isArchivedTasksLoading,
        isLoading: isLoading || authIsLoading,
        dbConnected,
        refetchDbData: fetchDbData,
        setCurrentBoardId,
        setCurrentView,
        setCurrentUserId,
        setFilters,
        setSelectedTaskModalId,
        setIsCreateModalOpen,
        setIsShortcutsModalOpen,
        setIsCommandPaletteOpen,
        setIsBoardSettingsOpen,
        setIsTagsManagerOpen,
        setIsTaskArchiveOpen,
        createTask,
        updateTask,
        moveTask,
        moveTaskToBoard,
        deleteTask,
        archiveTask,
        unarchiveTask,
        fetchArchivedTasks,
        addSubtask,
        toggleSubtask,
        deleteSubtask,
        reorderSubtasks,
        addDependency,
        removeDependency,
        addWorklog,
        addComment,
        createBoard,
        updateBoard,
        deleteBoard,
        createSprint,
        updateSprint,
        deleteSprint,
        startSprint,
        completeSprint,
        moveTaskToSprint,
        addColumn,
        updateColumn,
        reorderColumns,
        deleteColumn,
        addMember,
        updateMember,
        upsertMemberLocal,
        removeMemberLocal,
        updateIntegrationConfig,
        sendTestWebhook,
        startTimer,
        pauseTimer,
        resumeTimer,
        stopTimer,
        stopTimerAndLogWork,
        login: authLogin,
        logout: authLogout,
        isAuthenticated: authIsAuthenticated,
        resetToDemoData,
        emailNotifications,
        emailSettings,
        isEmailDrawerOpen,
        setIsEmailDrawerOpen,
        lastEmailAlertToast,
        clearEmailAlertToast,
        triggerEmailAlert,
        updateEmailSettings,
        markEmailAsRead,
        markAllEmailsAsRead,
        clearEmailHistory,
        deleteEmailNotification,
        retryEmailNotification,
        soundPreferences,
        updateSoundPreferences,
        playSoundEvent,
        myPermissions,
        isAdmin,
        can,
        attachmentsByTask,
        isAttachmentsLoading,
        fetchTaskAttachments,
        uploadTaskAttachment,
        deleteTaskAttachment,
        isBoardAccessOpen,
        setIsBoardAccessOpen,
        dailyTodos,
        todoSuggestions,
        isTodosLoading,
        fetchDailyTodos,
        createDailyTodo,
        toggleDailyTodo,
        updateDailyTodo,
        deleteDailyTodo,
        createTodoFromTask,
        notes,
        isNotesLoading,
        fetchNotes,
        createNote,
        updateNote,
        deleteNote,
        createNoteFromSprint,
        runNoteAi,
  runTaskAi,
        tagCatalog,
        fetchTags,
        createTag,
        updateTag,
        deleteTag,
        colorForTag,
      }}
    >
      {children}
    </AgileContext.Provider>
  );
};

export const useAgile = () => {
  const context = useContext(AgileContext);
  if (!context) {
    throw new Error('useAgile must be used within an AgileProvider');
  }
  return context;
};
