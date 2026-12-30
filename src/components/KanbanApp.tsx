"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  Plus,
  Sun,
  Shield,
  Search,
  RefreshCw,
  User as UserIcon,
  Mic,
  MicOff,
  History,
  Send,
  X,
  BarChart3,
  Loader2,
  CheckCircle2,
  Users,
  ClipboardList,
  LifeBuoy,
  Megaphone,
  Check,
  CheckCheck,
  Pencil,
  CalendarClock,
  Clock,
  Flame,
  BookOpen,
  Archive,
  MessageCircle,
  FileSpreadsheet,
  Inbox,
  Factory,
  Package,
} from "lucide-react";
import {
  COLUMNS,
  DEPARTMENT_MAP,
  DEPARTMENTS,
  DepartmentId,
  getUserDepartments,
  isValidDepartment,
  NotificationRecord,
  parseExtraDepartments,
  SafeUser,
  TaskStatus,
  TaskWithUsers,
  userHasDepartment,
} from "@/lib/types";
import { formatTimeShort, isTaskArchived, isTodayIso } from "@/lib/time";
import {
  AiTranscribeSingleResult,
  useAiAudioRecorder,
  useVoiceRecognition,
} from "@/lib/voice";
import { LoginView } from "./LoginView";
import { TaskCard } from "./TaskCard";
import { TaskModal } from "./TaskModal";
import { MorningPlanModal } from "./MorningPlanModal";
import { AdminModal } from "./AdminModal";
import { ProfileModal } from "./ProfileModal";
import { NotificationsDrawer } from "./NotificationsDrawer";
import { ActivityLogModal } from "./ActivityLogModal";
import { InstallAppBanner } from "./InstallAppBanner";
import { AnalyticsModal } from "./AnalyticsModal";
import { PushPromptBanner } from "./PushPromptBanner";
import { isUserOnline, TeamPresenceModal } from "./TeamPresenceModal";
import { SupportModal } from "./SupportModal";
import { PowerScheduleBar } from "./PowerScheduleBar";
import { GuideModal } from "./GuideModal";
import { OnboardingTour } from "./OnboardingTour";
import { ArchiveModal } from "./ArchiveModal";
import { AdminChatModal } from "./AdminChatModal";
import { DailyReportModal } from "./DailyReportModal";
import { OrdersTrackerModal } from "./OrdersTrackerModal";

function normalizeSearchText(raw: string): string {
  const map: Record<string, string> = {
    a: "а", b: "в", c: "с", e: "е", h: "н", i: "і",
    k: "к", m: "м", o: "о", p: "р", t: "т", x: "х",
    y: "у",
  };
  return raw
    .toLowerCase()
    .split("")
    .map((ch) => map[ch] ?? ch)
    .join("");
}

export function KanbanApp() {
  const [authLoaded, setAuthLoaded] = useState(false);
  const [user, setUser] = useState<SafeUser | null>(null);
  const [storageMode, setStorageMode] = useState<"supabase" | "local">("local");
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [telegramBotUsername, setTelegramBotUsername] = useState<string | null>(
    null
  );
  const [aiVoiceEnabled, setAiVoiceEnabled] = useState(false);
  const [largeMode, setLargeMode] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [updateReady, setUpdateReady] = useState(false);
  const loadedVersionRef = useRef<string | null>(null);

  const [users, setUsers] = useState<SafeUser[]>([]);
  const [tasks, setTasks] = useState<TaskWithUsers[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  // Board UI state
  const [selectedDept, setSelectedDept] = useState<DepartmentId>("design");
  const [filterUserId, setFilterUserId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"board" | "sent" | "inbox">("board");
  const [mobileColumn, setMobileColumn] = useState<TaskStatus>("todo");
  const [onlyMine, setOnlyMine] = useState(false);
  const [dateFilter, setDateFilter] = useState<"all" | "today">("all");
  const [search, setSearch] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);

  // Effortless inline Quick Add
  const [quickTitle, setQuickTitle] = useState("");
  const [quickSaving, setQuickSaving] = useState(false);

  // Modals & Drawers
  const [taskModal, setTaskModal] = useState<{
    mode: "create" | "edit" | "handoff";
    task?: TaskWithUsers | null;
    handoffSource?: TaskWithUsers | null;
    autoStartVoice?: boolean;
  } | null>(null);
  const [showMorningModal, setShowMorningModal] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showActivityLog, setShowActivityLog] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [showTeamPresence, setShowTeamPresence] = useState(false);
  const [showSupport, setShowSupport] = useState(false);
  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const [announcementTarget, setAnnouncementTarget] = useState<"department" | "users">("department");
  const [announcementDept, setAnnouncementDept] = useState<string>("all");
  const [announcementUserIds, setAnnouncementUserIds] = useState<string[]>([]);
  const [announcementUserQuery, setAnnouncementUserQuery] = useState("");
  const [announcementBody, setAnnouncementBody] = useState("");
  const [announcementSending, setAnnouncementSending] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showArchive, setShowArchive] = useState(false);
  const [showDailyReport, setShowDailyReport] = useState(false);
  const [showOrdersTracker, setShowOrdersTracker] = useState(false);
  const [showAdminChat, setShowAdminChat] = useState(false);
  const [chatInitialThreadId, setChatInitialThreadId] = useState<string | null>(
    null
  );
  const [chatInitialDraft, setChatInitialDraft] = useState("");
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [onboardingCheckedFor, setOnboardingCheckedFor] = useState<string | null>(
    null
  );
  const [onboardingCompleted, setOnboardingCompleted] = useState(true);
  const showOnboardingRef = useRef(false);
  useEffect(() => {
    showOnboardingRef.current = showOnboarding;
  }, [showOnboarding]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

  // Load saved Large Mode preference (60+)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = localStorage.getItem("kanban_large_mode") === "1";
    setLargeMode(saved);
    document.documentElement.classList.toggle("large-mode", saved);
  }, []);

  function handleToggleLargeMode(enabled: boolean) {
    setLargeMode(enabled);
    localStorage.setItem("kanban_large_mode", enabled ? "1" : "0");
    document.documentElement.classList.toggle("large-mode", enabled);
    showToast(enabled ? "Увімкнено великий шрифт" : "Звичайний розмір шрифту");
  }

  const handleQuickVoiceSegment = useCallback((segment: string) => {
    const clean = segment.trim();
    if (!clean) return;
    const formatted = clean.charAt(0).toUpperCase() + clean.slice(1);
    setQuickTitle((prev) =>
      prev.trim() ? `${prev.trim()} ${clean}` : formatted
    );
  }, []);

  const handleQuickAiResult = useCallback((res: AiTranscribeSingleResult) => {
    if (res.title) {
      setQuickTitle(res.title);
    }
  }, []);

  const quickVoice = useVoiceRecognition({
    keepAlive: true,
    onCommit: handleQuickVoiceSegment,
  });

  const quickAiVoice = useAiAudioRecorder({
    mode: "single",
    onSingleResult: handleQuickAiResult,
  });

  const isQuickRecording = aiVoiceEnabled
    ? quickAiVoice.recording
    : quickVoice.listening;
  const isQuickProcessing = aiVoiceEnabled && quickAiVoice.processing;

  // Register Service Worker for PWA & Push + unlock screen orientation for tablets
  useEffect(() => {
    if (typeof window === "undefined") return;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    try {
      const orient = screen.orientation as
        | (ScreenOrientation & { unlock?: () => void })
        | undefined;
      orient?.unlock?.();
    } catch {
      // ignore if unsupported
    }

    // Android 14/15 WebAPK (встановлений додаток) інколи малює статус-бар поверх верху вікна з inset=0
    try {
      const isStandalone =
        window.matchMedia?.("(display-mode: standalone)")?.matches ?? false;
      const isAndroid = /Android/i.test(navigator.userAgent);
      if (isStandalone && isAndroid) {
        const probe = document.createElement("div");
        probe.style.cssText =
          "position:fixed;top:0;left:0;width:0;height:env(safe-area-inset-top,0px);pointer-events:none;visibility:hidden;";
        document.body.appendChild(probe);
        const inset = probe.getBoundingClientRect().height;
        document.body.removeChild(probe);
        if (inset < 18) {
          document.documentElement.style.setProperty("--pwa-safe-top", "28px");
        }
      }
    } catch {
      // ignore
    }
  }, []);

  // Load auth session (with server-backed onboarding status)
  const loadMe = useCallback(async () => {
    try {
      const res = await fetch(`/api/auth/me?t=${Date.now()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      setStorageMode(data.storageMode || "local");
      setVapidPublicKey(data.vapidPublicKey || null);
      setTelegramBotUsername(data.telegramBotUsername || null);
      setAiVoiceEnabled(Boolean(data.aiVoiceEnabled));
      if (data.appVersion) {
        loadedVersionRef.current = data.appVersion;
      }
      if (data.user) {
        setUser(data.user);
        setOnboardingCompleted(Boolean(data.onboardingCompleted));
        setOnboardingCheckedFor(data.user.id);
        const allowed = new Set<DepartmentId>(getUserDepartments(data.user));
        const params = new URLSearchParams(window.location.search);
        const deptParam = params.get("dept");
        if (
          deptParam &&
          isValidDepartment(deptParam) &&
          (data.user.role === "admin" || allowed.has(deptParam))
        ) {
          setSelectedDept(deptParam);
        } else {
          setSelectedDept(data.user.department);
        }
        const chatParam = params.get("chat");
        if (chatParam) {
          if (data.user.role === "admin" && chatParam !== "open") {
            setChatInitialThreadId(chatParam);
          }
          setShowAdminChat(true);
        }
      } else {
        setUser(null);
        setOnboardingCheckedFor(null);
      }
    } finally {
      setAuthLoaded(true);
    }
  }, []);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  const fetchData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setRefreshing(true);
    try {
      // Передаємо ?seen=1 тільки коли користувач реально бачить робочу дошку
      const canMarkSeen =
        typeof document !== "undefined" &&
        document.visibilityState === "visible" &&
        !showOnboardingRef.current;
      const ts = Date.now();
      const [tasksRes, usersRes, notifRes, chatRes] = await Promise.all([
        fetch(`/api/tasks?${canMarkSeen ? "seen=1&" : ""}t=${ts}`, {
          cache: "no-store",
        }),
        fetch(`/api/users?t=${ts}`, { cache: "no-store" }),
        fetch(`/api/notifications?t=${ts}`, { cache: "no-store" }),
        fetch(`/api/chat?t=${ts}`, { cache: "no-store" }),
      ]);
      if (tasksRes.ok) {
        const d = await tasksRes.json();
        setTasks(d.tasks || []);
      }
      if (usersRes.ok) {
        const d = await usersRes.json();
        setUsers(d.users || []);
      }
      if (notifRes.ok) {
        const d = await notifRes.json();
        setNotifications(d.notifications || []);
        setUnreadCount(d.unreadCount || 0);
      }
      if (chatRes.ok) {
        const d = await chatRes.json();
        setUnreadChatCount(d.unreadCount || 0);
      }
    } finally {
      if (showSpinner) setRefreshing(false);
    }
  }, []);

  // Автоматична перевірка оновлень додатку (iPhone PWA + Android + ПК)
  const applyAppReload = useCallback(async () => {
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update();
      }
    } catch {
      // ignore
    }
    window.location.reload();
  }, []);

  // Інтерактивна екскурсія показується ЛИШЕ 1 раз (перевіряється на сервері + localStorage)
  useEffect(() => {
    if (!user || typeof window === "undefined") return;
    if (onboardingCheckedFor !== user.id) return;
    const doneKey = `kanban_onboarding_v2_done_${user.id}`;
    if (onboardingCompleted) {
      localStorage.setItem(doneKey, "1");
      return;
    }
    if (localStorage.getItem(doneKey) === "1") {
      // Синхронізуємо на сервер, щоб на інших пристроях теж не показувалося повторно
      fetch("/api/auth/onboarding", { method: "POST" }).catch(() => {});
      setOnboardingCompleted(true);
      return;
    }
    setViewMode("board");
    setShowOnboarding(true);
  }, [user, onboardingCheckedFor, onboardingCompleted]);

  const handleOpenTask = useCallback(
    (task: TaskWithUsers) => {
      setTaskModal({ mode: "edit", task });
      // Якщо виконавець відкрив задачу, яка ще не мала мітки перегляду — фіксуємо ✓✓
      if (user && task.assigned_to === user.id && !task.seen_at) {
        fetch(`/api/tasks/${task.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mark_seen: true }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d?.task) {
              setTasks((prev) =>
                prev.map((t) => (t.id === task.id ? d.task : t))
              );
            }
          })
          .catch(() => {});
      }
    },
    [user]
  );

  const hasOpenModal = Boolean(
    taskModal ||
      showMorningModal ||
      showAdminModal ||
      showProfileModal ||
      showNotifications ||
      showActivityLog ||
      showAnalytics ||
      showTeamPresence ||
      showSupport ||
      showGuide ||
      showArchive ||
      showDailyReport ||
      showAdminChat ||
      showOnboarding
  );

  const hasOpenModalRef = useRef(hasOpenModal);
  useEffect(() => {
    hasOpenModalRef.current = hasOpenModal;
    // Якщо оновлення чекало, поки користувач закриє вікно — оновлюємо одразу після закриття
    if (!hasOpenModal && updateReady) {
      applyAppReload();
    }
  }, [hasOpenModal, updateReady, applyAppReload]);

  const checkForAppUpdate = useCallback(async () => {
    try {
      const res = await fetch(`/api/auth/me?t=${Date.now()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      if (
        data.appVersion &&
        loadedVersionRef.current &&
        data.appVersion !== loadedVersionRef.current
      ) {
        const activeTag = document.activeElement?.tagName;
        const isTyping = activeTag === "INPUT" || activeTag === "TEXTAREA";
        if (!hasOpenModalRef.current && !isTyping) {
          applyAppReload();
        } else {
          setUpdateReady(true);
        }
      }
    } catch {
      // ignore
    }
  }, [applyAppReload]);

  // Fetch on login + poll tasks every 10s + check app version every 30s + on resume
  useEffect(() => {
    if (!user) return;
    fetchData(false);

    const taskInterval = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchData(false);
      }
    }, 10_000);

    const versionInterval = setInterval(() => {
      if (document.visibilityState === "visible") {
        checkForAppUpdate();
      }
    }, 30_000);

    const onResume = () => {
      if (document.visibilityState === "visible") {
        fetchData(false);
        checkForAppUpdate();
      }
    };
    window.addEventListener("focus", onResume);
    document.addEventListener("visibilitychange", onResume);
    return () => {
      clearInterval(taskInterval);
      clearInterval(versionInterval);
      window.removeEventListener("focus", onResume);
      document.removeEventListener("visibilitychange", onResume);
    };
  }, [user, fetchData, checkForAppUpdate]);

  // Effortless inline quick-add submit
  async function handleQuickAdd(e: React.FormEvent) {
    e.preventDefault();
    const combined = [quickTitle.trim(), quickVoice.interimText.trim()]
      .filter(Boolean)
      .join(" ")
      .trim();
    if (quickVoice.listening) quickVoice.stop();
    if (quickAiVoice.recording) quickAiVoice.stop();
    const title = combined;
    if (!title || !user) return;
    setQuickSaving(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          department: selectedDept,
          assigned_to: user.id,
          priority: "normal",
        }),
      });
      if (res.ok) {
        setQuickTitle("");
        setMobileColumn("todo");
        fetchData(false);
        showToast("Задачу додано у «Виконати»");
      }
    } finally {
      setQuickSaving(false);
    }
  }

  // Move task status (optimistic update)
  async function handleMoveTask(taskId: string, newStatus: TaskStatus) {
    const existingTask = tasks.find((t) => t.id === taskId);
    // Якщо картку випадково потягнули й залишили в тій самій колонці — нічого не змінюємо
    if (existingTask && existingTask.status === newStatus) {
      return;
    }
    const now = new Date().toISOString();
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        const autoClaim =
          user &&
          user.role !== "admin" &&
          t.status === "todo" &&
          newStatus === "in_progress" &&
          t.assigned_to !== user.id;
        return {
          ...t,
          status: newStatus,
          ...(autoClaim
            ? {
                assigned_to: user.id,
                assignee_name: user.full_name,
                assignee_department: user.department,
              }
            : {}),
          started_at:
            newStatus === "in_progress" || newStatus === "done"
              ? t.started_at || now
              : t.started_at,
          completed_at: newStatus === "done" ? now : null,
        };
      })
    );

    const res = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.chainForwarded) {
        showToast(
          `Етап виконано! Передано: ${data.nextAssigneeName || "наступному"}`
        );
        fetchData(false);
      } else {
        setTasks((prev) => prev.map((t) => (t.id === taskId ? data.task : t)));
        if (newStatus === "in_progress") showToast("Переведено у «В роботі»");
        else if (newStatus === "done") showToast("Задачу виконано!");
        else showToast("Повернуто у «Виконати»");
      }
    } else {
      fetchData(false);
    }
  }

  async function handlePauseAction(
    taskId: string,
    action: "pause" | "resume" | "adjust_resume",
    resumedAtIso?: string
  ) {
    const res = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pause_action: action,
        ...(resumedAtIso ? { resumed_at: resumedAtIso } : {}),
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.task) {
        setTasks((prev) => prev.map((t) => (t.id === taskId ? data.task : t)));
      } else {
        fetchData(false);
      }
      if (action === "pause") showToast("Задачу поставлено на паузу");
      else if (action === "resume") showToast("Виконання задачі продовжено");
      else showToast("Час продовження оновлено");
    } else {
      fetchData(false);
    }
  }

  // Drag & Drop handlers (desktop)
  function handleDragStart(e: React.DragEvent, taskId: string) {
    e.dataTransfer.setData("text/plain", taskId);
    e.dataTransfer.effectAllowed = "move";
  }

  function handleDrop(e: React.DragEvent, colStatus: TaskStatus) {
    e.preventDefault();
    setDragOverCol(null);
    const taskId = e.dataTransfer.getData("text/plain");
    if (taskId) {
      handleMoveTask(taskId, colStatus);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setShowProfileModal(false);
  }

  async function handleMarkAllRead() {
    await fetch("/api/notifications", { method: "PATCH" });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
  }

  async function handleSelectNotification(n: NotificationRecord) {
    if (!n.is_read) {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: n.id }),
      });
      setNotifications((prev) =>
        prev.map((item) =>
          item.id === n.id ? { ...item, is_read: true } : item
        )
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    setShowNotifications(false);
    if (!n.task_id && n.title.startsWith("💬")) {
      setShowAdminChat(true);
      return;
    }
    if (n.task_id) {
      const found = tasks.find((t) => t.id === n.task_id);
      if (found) {
        setSelectedDept(found.department);
        setMobileColumn(found.status);
        setTaskModal({ mode: "edit", task: found });
      }
    }
  }

  // Departments visible to current user
  const visibleDepartments = useMemo(() => {
    if (!user) return DEPARTMENTS;
    if (user.role === "admin") return DEPARTMENTS;
    const allowed = new Set<DepartmentId>(getUserDepartments(user));
    return DEPARTMENTS.filter((d) => allowed.has(d.id));
  }, [user]);

  // Відокремлюємо активні задачі дошки від архіву (готові > 24 год)
  const activeTasks = useMemo(
    () => tasks.filter((t) => !isTaskArchived(t)),
    [tasks]
  );

  const archivedTasks = useMemo(
    () => tasks.filter((t) => isTaskArchived(t)),
    [tasks]
  );

  const deptCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const d of visibleDepartments) map[d.id] = 0;
    for (const t of activeTasks) {
      if (t.status !== "done") {
        map[t.department] = (map[t.department] || 0) + 1;
      }
    }
    return map;
  }, [activeTasks, visibleDepartments]);

  // Працівники поточного відділу та скільки з них зараз у мережі
  const deptTeamStats = useMemo(() => {
    const members = users.filter((u) => {
      if (!u.is_active || u.username === "admin") return false;
      if (u.department === selectedDept) return true;
      const extras = parseExtraDepartments(
        u.secondary_department,
        u.department
      );
      return extras.length <= 2 && userHasDepartment(u, selectedDept);
    });
    const online = members.filter((u) => isUserOnline(u.last_seen_at)).length;
    return { total: members.length, online };
  }, [users, selectedDept]);

  // Задачі, які поточний користувач делегував іншим колегам (у т.ч. в інші відділи)
  const sentTasks = useMemo(() => {
    if (!user) return [];
    const q = search.trim().toLowerCase();
    return activeTasks.filter((t) => {
      if (t.created_by !== user.id || t.assigned_to === user.id) return false;
      if (dateFilter === "today" && !isTodayIso(t.created_at)) return false;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !t.description.toLowerCase().includes(q) &&
        !t.assignee_name.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activeTasks, user, dateFilter, search]);

  const sentActiveCount = useMemo(
    () =>
      activeTasks.filter(
        (t) =>
          user &&
          t.created_by === user.id &&
          t.assigned_to !== user.id &&
          t.status !== "done"
      ).length,
    [activeTasks, user]
  );

  // Задачі, які призначені поточному користувачеві (від колег або собі)
  const inboxTasks = useMemo(() => {
    if (!user) return [];
    const q = search.trim().toLowerCase();
    return activeTasks.filter((t) => {
      const isForMe =
        t.assigned_to === user.id || Boolean(t.assignee_ids?.includes(user.id));
      if (!isForMe) return false;
      if (dateFilter === "today" && !isTodayIso(t.created_at)) return false;
      if (q) {
        const nq = normalizeSearchText(q);
        const hay = normalizeSearchText(
          `${t.title} ${t.description} ${t.creator_name}`
        );
        if (!hay.includes(nq)) return false;
      }
      return true;
    });
  }, [activeTasks, user, dateFilter, search]);

  const inboxActiveCount = useMemo(
    () =>
      activeTasks.filter(
        (t) =>
          user &&
          (t.assigned_to === user.id ||
            Boolean(t.assignee_ids?.includes(user.id))) &&
          t.status !== "done"
      ).length,
    [activeTasks, user]
  );

  const visibleTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeTasks.filter((t) => {
      const isMyChain =
        Boolean(user && t.chain) &&
        (t.created_by === user!.id ||
          t.chain!.steps.some((s) => s.user_id === user!.id));
      const matchesDept =
        t.department === selectedDept ||
        (isMyChain && user && selectedDept === user.department);
      if (filterUserId && t.assigned_to !== filterUserId) return false;
      if (!matchesDept) return false;
      if (
        onlyMine &&
        user &&
        t.assigned_to !== user.id &&
        !t.assignee_ids?.includes(user.id) &&
        !isMyChain
      )
        return false;
      if (dateFilter === "today" && !isTodayIso(t.created_at)) return false;
      if (q) {
        const nq = normalizeSearchText(q);
        const hay = normalizeSearchText(
          `${t.title} ${t.description} ${t.assignee_name} ${(t.assignee_names || []).join(" ")} ${t.creator_name}`
        );
        if (!hay.includes(nq)) return false;
      }
      return true;
    });
  }, [activeTasks, selectedDept, onlyMine, user, dateFilter, search, filterUserId]);

  // Живий випадаючий список пошуку по ВСІХ доступних задачах (включно з Архів)
  const searchDropdownResults = useMemo(() => {
    const q = search.trim();
    if (!q) return [];
    const nq = normalizeSearchText(q);
    return tasks
      .filter((t) => {
        const hay = normalizeSearchText(
          `${t.title} ${t.description} ${t.assignee_name} ${(t.assignee_names || []).join(" ")} ${t.creator_name}`
        );
        return hay.includes(nq);
      })
      .slice(0, 12);
  }, [tasks, search]);

  const tasksByStatus = useMemo(() => {
    const grouped: Record<TaskStatus, TaskWithUsers[]> = {
      todo: [],
      in_progress: [],
      done: [],
    };
    for (const t of visibleTasks) {
      let col: TaskStatus = t.status;
      if (user && t.chain && t.chain.steps.length > 0) {
        const myStep = t.chain.steps.find((s) => s.user_id === user.id);
        const allDone = t.chain.steps.every((s) => s.status === "done");
        if (allDone || t.status === "done") {
          col = "done";
        } else if (myStep && myStep.status === "done") {
          // Свій етап уже завершено — залишаємо задачу в «Готово» для звітності, але з доступом до всіх наступних галочок
          col = "done";
        } else if (t.created_by === user.id && t.assigned_to !== user.id) {
          // Автор бачить активний ланцюжок у своїй колонці «В роботі», поки інші виконують наступні кроки
          col = "in_progress";
        }
      }
      grouped[col].push(t);
    }
    return grouped;
  }, [visibleTasks, user]);

  if (!authLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="glass-surface px-5 py-3 rounded-2xl text-sm text-zinc-500">
          Завантаження...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        storageMode={storageMode}
        onLoggedIn={(loggedUser) => {
          setUser(loggedUser);
          setSelectedDept(loggedUser.department);
          loadMe();
        }}
      />
    );
  }

  const activeDeptInfo = DEPARTMENT_MAP[selectedDept];

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden flex flex-col pb-24 md:pb-8">
      {/* Sticky Frosted Glass Header (with Android/iOS safe-area top inset) */}
      <header className="sticky top-0 z-30 glass-bar safe-top-header">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 min-h-14 py-1.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-semibold text-base text-zinc-900 tracking-tight truncate">
              {viewMode === "sent"
                ? "Від мене"
                : viewMode === "inbox"
                  ? "Мені"
                  : activeDeptInfo?.name ?? "Канбан"}
            </div>
            <div className="text-[11px] text-zinc-500 truncate">
              {user.full_name}
            </div>
          </div>

          <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
            <button
              type="button"
              data-tour="morning-plan"
              onClick={() => setShowMorningModal(true)}
              className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-full bg-amber-400/20 hover:bg-amber-400/30 border border-amber-500/25 text-amber-900 text-xs font-medium transition shrink-0"
              title="Внести список задач на день (кілька задач)"
            >
              <Sun className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="hidden sm:inline">План на день</span>
            </button>

            <button
              type="button"
              data-tour="create-task-desktop"
              onClick={() => setTaskModal({ mode: "create" })}
              className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium transition shadow-sm shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Створити задачу
            </button>

            <button
              type="button"
              data-tour="activity-log"
              onClick={() => setShowActivityLog(true)}
              className="p-1.5 sm:p-2 rounded-full text-zinc-600 hover:bg-white/70 transition shrink-0"
              title="Журнал активності"
            >
              <History className="w-4 h-4" />
            </button>

            {user.username === "it_dev" && (
              <button
                type="button"
                onClick={() => setShowOrdersTracker(true)}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-800 border border-indigo-200 hover:bg-indigo-100 transition"
                title="Переглянути стадії замовлень (прев'ю ІТ розробника)"
              >
                <Package className="w-3 h-3 shrink-0" />
                <span>Замовлення</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setChatInitialThreadId(null);
                setChatInitialDraft("");
                setShowAdminChat(true);
              }}
              className="relative p-1.5 sm:p-2 rounded-full text-zinc-700 hover:bg-white/70 transition shrink-0"
              title={
                user.role === "admin"
                  ? "Чати з колегами"
                  : "Написати адміністратору"
              }
            >
              <MessageCircle className="w-4 h-4" />
              {unreadChatCount > 0 && (
                <span className="absolute top-0.5 right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadChatCount > 9 ? "9+" : unreadChatCount}
                </span>
              )}
            </button>

            <button
              type="button"
              data-tour="notifications"
              onClick={() => setShowNotifications(true)}
              className="relative p-1.5 sm:p-2 rounded-full text-zinc-600 hover:bg-white/70 transition shrink-0"
              title="Сповіщення"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-0.5 right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              data-tour="admin-analytics"
              onClick={() => setShowAnalytics(true)}
              className="p-1.5 sm:p-2 rounded-full text-zinc-700 hover:bg-white/70 transition shrink-0"
              title={
                user.role === "admin"
                  ? "Статистика команди"
                  : "Завантаженість команди"
              }
            >
              <BarChart3 className="w-4 h-4" />
            </button>

            {(user.username === "it_dev" || user.department === "technologist") && (
              <a
                href="/production"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold transition shrink-0"
                title="Відкрити блок «Виробництво»"
              >
                <Factory className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Виробництво</span>
              </a>
            )}

            {user.department === "managers" && (
              <a
                href="/production"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 text-xs font-semibold transition shrink-0"
                title="Переглянути замовлення та стадії розробки"
              >
                <ClipboardList className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Замовлення</span>
              </a>
            )}

            {user.role === "admin" && (
              <button
                type="button"
                onClick={() => setShowDailyReport(true)}
                className="p-1.5 sm:p-2 rounded-full text-emerald-700 hover:bg-emerald-50 transition shrink-0"
                title="Щоденний звіт (таблиці + Excel)"
              >
                <FileSpreadsheet className="w-4 h-4" />
              </button>
            )}

            {user.role === "admin" && (
              <button
                type="button"
                data-tour="admin-panel"
                onClick={() => setShowAdminModal(true)}
                className="p-1.5 sm:p-2 rounded-full text-zinc-700 hover:bg-white/70 transition shrink-0"
                title="Працівники та коди"
              >
                <Shield className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setAnnouncementOpen(true)}
              className="p-1.5 sm:p-2 rounded-full text-zinc-600 hover:bg-white/70 transition shrink-0"
              title="Написати оголошення"
            >
              <Megaphone className="w-4 h-4" />
            </button>

            <button
              type="button"
              data-tour="support"
              onClick={() => setShowSupport(true)}
              className="p-1.5 sm:p-2 rounded-full text-zinc-600 hover:bg-white/70 transition shrink-0"
              title="Технічна підтримка"
            >
              <LifeBuoy className="w-4 h-4" />
            </button>

            <button
              type="button"
              data-tour="profile"
              onClick={() => setShowProfileModal(true)}
              className="p-1.5 sm:p-2 rounded-full text-zinc-600 hover:bg-white/70 transition shrink-0"
              title="Профіль"
            >
              <UserIcon className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Department Switcher + «Мені» / «Від мене» / «Архів» / «Чат» */}
        <div data-tour="dept-tabs" className="border-t border-white/50">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 flex items-center gap-1.5 overflow-x-auto md:overflow-visible md:flex-wrap no-scrollbar">
            {/* Mobile compact department dropdown */}
            <select
              value={viewMode === "board" ? selectedDept : ""}
              onChange={(e) => {
                const val = e.target.value;
                if (isValidDepartment(val)) {
                  setSelectedDept(val);
                  setViewMode("board");
                }
              }}
              aria-label="Обрати відділ"
              className="md:hidden shrink-0 px-3 py-1.5 rounded-full bg-zinc-900 text-white text-xs font-semibold shadow-sm focus:outline-none max-w-[165px]"
            >
              {viewMode !== "board" && (
                <option value="" disabled>
                  Відділ...
                </option>
              )}
              {visibleDepartments.map((dept) => {
                const count = deptCounts[dept.id] || 0;
                return (
                  <option
                    key={dept.id}
                    value={dept.id}
                    className="bg-white text-zinc-900"
                  >
                    {dept.name}
                    {count > 0 ? ` (${count})` : ""}
                  </option>
                );
              })}
            </select>

            {visibleDepartments.map((dept) => {
              const active = viewMode === "board" && selectedDept === dept.id;
              const count = deptCounts[dept.id] || 0;
              return (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() => {
                    setSelectedDept(dept.id);
                    setViewMode("board");
                  }}
                  className={`hidden md:inline-flex shrink-0 items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition ${
                    active
                      ? "bg-zinc-900 text-white shadow-sm"
                      : "bg-white/60 text-zinc-700 hover:bg-white/85 border border-white/80"
                  }`}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: dept.color }}
                  />
                  <span>{dept.name}</span>
                  {count > 0 && (
                    <span
                      className={`text-[10px] font-semibold px-1.5 rounded-full ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-zinc-900/8 text-zinc-600"
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setViewMode("inbox")}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition ${
                viewMode === "inbox"
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "bg-emerald-50/80 text-emerald-800 hover:bg-emerald-100/80 border border-emerald-200/70"
              }`}
              title="Усі задачі, призначені особисто вам"
            >
              <Inbox className="w-3 h-3 shrink-0" />
              <span>Мені</span>
              {inboxActiveCount > 0 && (
                <span
                  className={`text-[10px] font-semibold px-1.5 rounded-full ${
                    viewMode === "inbox"
                      ? "bg-white/20 text-white"
                      : "bg-emerald-600/15 text-emerald-800"
                  }`}
                >
                  {inboxActiveCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setViewMode("sent")}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition ${
                viewMode === "sent"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "bg-blue-50/80 text-blue-800 hover:bg-blue-100/80 border border-blue-200/70"
              }`}
              title="Задачі, які ви призначили іншим працівникам"
            >
              <Send className="w-3 h-3 shrink-0" />
              <span>Від мене</span>
              {sentActiveCount > 0 && (
                <span
                  className={`text-[10px] font-semibold px-1.5 rounded-full ${
                    viewMode === "sent"
                      ? "bg-white/20 text-white"
                      : "bg-blue-600/15 text-blue-800"
                  }`}
                >
                  {sentActiveCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowArchive(true)}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition bg-white/60 text-zinc-700 hover:bg-white/85 border border-white/80"
              title="Архів задач, виконаних більше 24 годин тому"
            >
              <Archive className="w-3 h-3 shrink-0 text-zinc-500" />
              <span>Архів</span>
              {archivedTasks.length > 0 && (
                <span className="text-[10px] font-semibold px-1.5 rounded-full bg-zinc-900/8 text-zinc-600">
                  {archivedTasks.length}
                </span>
              )}
            </button>

            {user.username === "it_dev" && (
              <button
                type="button"
                onClick={() => setShowOrdersTracker(true)}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-800 border border-indigo-200 hover:bg-indigo-100 transition"
                title="Переглянути стадії замовлень (прев'ю ІТ розробника)"
              >
                <Package className="w-3 h-3 shrink-0" />
                <span>Замовлення</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setChatInitialThreadId(null);
                setChatInitialDraft("");
                setShowAdminChat(true);
              }}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition border ${
                unreadChatCount > 0
                  ? "bg-rose-600 text-white border-rose-600 shadow-xs"
                  : "bg-white/70 text-zinc-800 hover:bg-white border-zinc-200"
              }`}
              title={
                user.role === "admin"
                  ? "Листування з працівниками"
                  : "Написати уточнення адміністратору"
              }
            >
              <MessageCircle className="w-3 h-3 shrink-0" />
              <span>
                {user.role === "admin" ? "Чати з колегами" : "Чат з адміном"}
              </span>
              {unreadChatCount > 0 && (
                <span
                  className={`text-[10px] font-bold px-1.5 rounded-full ${
                    unreadChatCount > 0
                      ? "bg-white text-rose-600"
                      : "bg-rose-600 text-white"
                  }`}
                >
                  {unreadChatCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Automatic Update Ready Banner (only if user was mid-edit when update arrived) */}
      {updateReady && (
        <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 pt-2.5">
          <button
            type="button"
            onClick={applyAppReload}
            className="w-full py-2.5 px-4 rounded-2xl bg-zinc-900 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-md"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Вийшло оновлення додатку — натисніть, щоб оновити зараз
          </button>
        </div>
      )}

      {/* Install as Mobile App Banner (Android 1-tap / iOS guide) */}
      <InstallAppBanner />

      {/* 1-tap Push Notifications Prompt Banner */}
      <PushPromptBanner
        vapidPublicKey={vapidPublicKey}
        onEnabled={(msg) => showToast(msg)}
      />

      {/* Power Outage Schedule Bar (Вінниця · Черга 6.2) */}
      <PowerScheduleBar
        isAdmin={user.role === "admin"}
        onAlert={showToast}
      />

      {/* Effortless Inline Quick-Add + Compact Filter Row */}
      <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 pt-3.5 pb-2 space-y-2.5">
        {viewMode === "board" && (
        <>
          {filterUserId && (
            <div className="max-w-[1600px] mx-auto px-4 pt-3 flex items-center gap-2">
              <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-semibold">
                Задачі працівника:{" "}
                {users.find((u) => u.id === filterUserId)?.full_name ?? "Працівник"}
              </span>
              <button
                type="button"
                onClick={() => setFilterUserId(null)}
                className="px-3 py-1.5 rounded-xl bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-xs font-semibold"
              >
                Відмінити
              </button>
            </div>
          )}
        </>
      )}
      {viewMode === "board" && (
          <form
            data-tour="quick-add"
            onSubmit={handleQuickAdd}
            className="glass-surface rounded-2xl p-1.5 flex items-center gap-1.5"
          >
            <input
              type="text"
              value={
                quickVoice.listening && quickVoice.interimText
                  ? quickTitle
                    ? `${quickTitle} ${quickVoice.interimText}`
                    : quickVoice.interimText
                  : quickTitle
              }
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder={
                isQuickProcessing
                  ? "ШІ розшифровує голос..."
                  : isQuickRecording
                    ? "Слухаю... Говоріть і натисніть стоп"
                    : "+ 1 задача собі..."
              }
              className="flex-1 bg-transparent px-3 py-2 text-sm sm:text-[15px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none min-w-0"
            />
            <button
              type="button"
              disabled={isQuickProcessing}
              onClick={() =>
                aiVoiceEnabled ? quickAiVoice.toggle() : quickVoice.toggle()
              }
              title={
                aiVoiceEnabled
                  ? "Надиктувати задачу голосом (ШІ)"
                  : "Надиктувати задачу голосом"
              }
              className={`p-2.5 rounded-xl transition shrink-0 ${
                isQuickRecording
                  ? "bg-rose-500 text-white animate-pulse"
                  : "bg-white/75 hover:bg-white text-zinc-600"
              }`}
            >
              {isQuickProcessing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isQuickRecording ? (
                <MicOff className="w-4 h-4" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>
            <button
              type="submit"
              disabled={
                quickSaving ||
                (!quickTitle.trim() && !quickVoice.interimText.trim())
              }
              title="Додати у «Виконати»"
              className="px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium inline-flex items-center gap-1 transition disabled:opacity-35 shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Додати</span>
            </button>
          </form>
        )}

        {/* Subtle Filter Chips */}
        <div
          data-tour="filters"
          className="flex items-center justify-between gap-2 min-w-0"
        >
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0">
            <button
              type="button"
              onClick={() =>
                setDateFilter(dateFilter === "today" ? "all" : "today")
              }
              className={`shrink-0 whitespace-nowrap px-3 py-1 rounded-full text-xs font-medium transition ${
                dateFilter === "today"
                  ? "bg-zinc-900 text-white"
                  : "bg-white/60 text-zinc-600 hover:bg-white/85 border border-white/80"
              }`}
            >
              {dateFilter === "today" ? "Сьогодні" : "Усі дні"}
            </button>

            {viewMode === "board" && (
        <>
          {filterUserId && (
            <div className="max-w-[1600px] mx-auto px-4 pt-3 flex items-center gap-2">
              <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-semibold">
                Задачі працівника:{" "}
                {users.find((u) => u.id === filterUserId)?.full_name ?? "Працівник"}
              </span>
              <button
                type="button"
                onClick={() => setFilterUserId(null)}
                className="px-3 py-1.5 rounded-xl bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-xs font-semibold"
              >
                Відмінити
              </button>
            </div>
          )}
        </>
      )}
      {viewMode === "board" && (
              <>
                <button
                  type="button"
                  onClick={() => setOnlyMine((v) => !v)}
                  className={`shrink-0 whitespace-nowrap px-3 py-1 rounded-full text-xs font-medium transition ${
                    onlyMine
                      ? "bg-zinc-900 text-white"
                      : "bg-white/60 text-zinc-600 hover:bg-white/85 border border-white/80"
                  }`}
                >
                  Тільки мої
                </button>

                <button
                  type="button"
                  onClick={() => setShowTeamPresence(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-white/60 text-zinc-700 hover:bg-white/85 border border-white/80 transition"
                  title="Хто у відділі зараз в мережі"
                >
                  <Users className="w-3.5 h-3.5 text-zinc-500" />
                  <span>{deptTeamStats.total}</span>
                  {deptTeamStats.online > 0 && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      {deptTeamStats.online}
                    </span>
                  )}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(true)}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-white/75 text-zinc-800 hover:bg-white border border-white transition"
              title="Покрокова інструкція користувача"
            >
              <BookOpen className="w-3.5 h-3.5 text-blue-600" />
              <span>Інструкція</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {showSearch ? (
              <div className="relative">
                <div className="flex items-center bg-white border border-zinc-300 rounded-full px-2.5 py-1 shadow-xs">
                  <Search className="w-3.5 h-3.5 text-zinc-400 mr-1.5" />
                  <input
                    type="text"
                    value={search}
                    onFocus={() => setSearchDropdownOpen(true)}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setSearchDropdownOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setSearchDropdownOpen(false);
                    }}
                    placeholder="Пошук задач..."
                    autoFocus
                    className="w-32 sm:w-48 bg-transparent text-xs text-zinc-900 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setSearchDropdownOpen(false);
                      setShowSearch(false);
                    }}
                    className="text-zinc-400 hover:text-zinc-700 ml-1"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {search.trim().length > 0 && searchDropdownOpen && (
                  <div className="absolute right-0 mt-1.5 w-[calc(100vw-24px)] max-w-sm rounded-2xl bg-white border border-zinc-200 shadow-xl z-40 overflow-hidden">
                    <div className="flex items-center justify-between px-3.5 py-2 bg-zinc-50 border-b border-zinc-200">
                      <span className="text-[11px] font-medium text-zinc-500">
                        Знайдено: {searchDropdownResults.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSearchDropdownOpen(false)}
                        className="text-[11px] font-semibold text-blue-700 hover:text-blue-900"
                      >
                        Приховати
                      </button>
                    </div>
                    <div className="max-h-64 overflow-y-auto divide-y divide-zinc-100">
                    {searchDropdownResults.length === 0 ? (
                      <div className="p-3.5 text-xs text-zinc-400 text-center">
                        Нічого не знайдено за «{search}»
                      </div>
                    ) : (
                      searchDropdownResults.map((item) => {
                        const dept = DEPARTMENT_MAP[item.department];
                        const archived = isTaskArchived(item);
                        const statusText = archived
                          ? "Архів"
                          : item.status === "done"
                            ? "Готово"
                            : item.status === "in_progress"
                              ? "В роботі"
                              : "Виконати";
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              handleOpenTask(item);
                              setShowSearch(false);
                            }}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 transition space-y-0.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-zinc-900 truncate">
                                {item.title}
                              </span>
                              <span
                                className={`shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                                  archived
                                    ? "bg-zinc-200 text-zinc-700"
                                    : item.status === "done"
                                      ? "bg-emerald-100 text-emerald-800"
                                      : item.status === "in_progress"
                                        ? "bg-sky-100 text-sky-800"
                                        : "bg-zinc-100 text-zinc-700"
                                }`}
                              >
                                {statusText}
                              </span>
                            </div>
                            <div className="text-[11px] text-zinc-500 truncate">
                              {dept?.shortName ?? item.department} ·{" "}
                              {item.assignee_name} · від {item.creator_name}
                            </div>
                          </button>
                        );
                      })
                    )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowSearch(true)}
                className="p-1.5 rounded-full bg-white/60 hover:bg-white/85 border border-white/80 text-zinc-600 transition"
                title="Пошук"
              >
                <Search className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => fetchData(true)}
              title="Оновити"
              className="p-1.5 rounded-full bg-white/60 hover:bg-white/85 border border-white/80 text-zinc-600 transition"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? "animate-spin text-zinc-900" : ""}`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Glass Column Switcher (< lg, only in board mode) */}
      {viewMode === "board" && (
        <>
          {filterUserId && (
            <div className="max-w-[1600px] mx-auto px-4 pt-3 flex items-center gap-2">
              <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-semibold">
                Задачі працівника:{" "}
                {users.find((u) => u.id === filterUserId)?.full_name ?? "Працівник"}
              </span>
              <button
                type="button"
                onClick={() => setFilterUserId(null)}
                className="px-3 py-1.5 rounded-xl bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-xs font-semibold"
              >
                Відмінити
              </button>
            </div>
          )}
        </>
      )}
      {viewMode === "board" && (
        <div data-tour="columns-mobile" className="md:hidden px-3 py-1.5">
          <div className="grid grid-cols-3 gap-1 glass-surface p-1 rounded-2xl">
            {COLUMNS.map((col) => {
              const active = mobileColumn === col.id;
              const count = tasksByStatus[col.id].length;
              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => setMobileColumn(col.id)}
                  className={`py-2 px-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                    active
                      ? "bg-white text-zinc-900 shadow-sm"
                      : "text-zinc-600"
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${col.dotColor}`} />
                  <span className="truncate">{col.title}</span>
                  <span
                    className={`text-[10px] font-semibold px-1.5 rounded-full ${
                      active
                        ? "bg-zinc-100 text-zinc-700"
                        : "bg-zinc-900/8 text-zinc-500"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Board Area */}
      <main className="max-w-7xl w-full mx-auto px-3 sm:px-6 flex-1">
        {viewMode === "inbox" ? (
          /* Single-column list of tasks assigned to the current user */
          <div className="max-w-3xl mx-auto pt-2 space-y-3">
            {inboxTasks.length === 0 ? (
              <div className="glass-surface rounded-2xl p-8 text-center text-sm text-zinc-400">
                Наразі у вас немає призначених задач.
              </div>
            ) : (
              inboxTasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  currentUserId={user.id}
                  onMove={handleMoveTask}
                  onPauseAction={handlePauseAction}
                  onOpen={handleOpenTask}
                />
              ))
            )}
          </div>
        ) : viewMode === "sent" ? (
          /* Single-column list of tasks delegated by current user to others */
          <div className="max-w-3xl mx-auto pt-2 space-y-3">
            {sentTasks.length === 0 ? (
              <div className="glass-surface rounded-2xl p-8 text-center text-sm text-zinc-400">
                Ви ще не призначали задач іншим працівникам.
              </div>
            ) : (
              sentTasks.map((task) => {
                const dept = DEPARTMENT_MAP[task.department];
                const statusBadge =
                  task.status === "done"
                    ? {
                        label: "Готово",
                        cls: "bg-emerald-600 text-white",
                      }
                    : task.status === "in_progress"
                      ? {
                          label: "В роботі",
                          cls: "bg-sky-600 text-white",
                        }
                      : {
                          label: "Виконати",
                          cls: "bg-zinc-800 text-white",
                        };

                return (
                  <div
                    key={task.id}
                    onClick={() => setTaskModal({ mode: "edit", task })}
                    className={`glass-card rounded-2xl p-4 cursor-pointer space-y-2.5 transition ${
                      task.priority === "urgent"
                        ? "ring-1 ring-rose-400/70"
                        : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-xl ${statusBadge.cls}`}
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-white/90" />
                          {statusBadge.label}
                        </span>
                        {task.priority === "urgent" && (
                          <span className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1 rounded-xl bg-rose-600 text-white">
                            <Flame className="w-3.5 h-3.5 fill-current" />
                            ТЕРМІНОВО
                          </span>
                        )}
                        {dept && (
                          <span
                            className={`text-xs font-medium px-2.5 py-1 rounded-xl ${dept.badgeBg} ${dept.badgeText}`}
                          >
                            {dept.name}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                        <span
                          className={`inline-flex items-center gap-0.5 ${
                            task.seen_at
                              ? "text-sky-600 font-medium"
                              : "text-zinc-400"
                          }`}
                          title={
                            task.seen_at
                              ? `Виконавець переглянув(ла): ${formatTimeShort(task.seen_at)}`
                              : "Доставлено · ще не переглянуто виконавцем"
                          }
                        >
                          {task.seen_at ? (
                            <>
                              <CheckCheck className="w-3.5 h-3.5" />
                              {formatTimeShort(task.seen_at)}
                            </>
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatTimeShort(task.created_at)}
                        </span>
                      </div>
                    </div>

                    <div className="text-[15px] font-semibold text-zinc-900">
                      {task.title}
                    </div>

                    {task.description && (
                      <p className="text-xs text-zinc-500 line-clamp-2">
                        {task.description}
                      </p>
                    )}

                    <div className="pt-2 border-t border-zinc-900/5 flex items-center justify-between gap-2 flex-wrap text-xs">
                      <div className="flex items-center gap-2 flex-wrap text-zinc-600">
                        <span>
                          Кому:{" "}
                          <strong className="text-zinc-900">
                            {task.assignee_name}
                          </strong>
                        </span>
                        {task.due_at && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-indigo-700 bg-indigo-500/10 px-2 py-0.5 rounded-full">
                            <CalendarClock className="w-3 h-3" />
                            До {formatTimeShort(task.due_at)}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setTaskModal({ mode: "edit", task });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/80 hover:bg-white border border-zinc-200/80 text-xs font-medium text-zinc-700 transition"
                      >
                        <Pencil className="w-3 h-3" />
                        Змінити
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <>
            {/* Mobile Single Column View */}
            <div className="md:hidden space-y-3 pt-2">
              {tasksByStatus[mobileColumn].length === 0 ? (
                <div className="glass-surface rounded-2xl p-8 text-center text-sm text-zinc-400">
                  У колонці «{COLUMNS.find((c) => c.id === mobileColumn)?.title}»
                  поки порожньо
                </div>
              ) : (
                tasksByStatus[mobileColumn].map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    currentUserId={user.id}
                    onMove={handleMoveTask}
                    onPauseAction={handlePauseAction}
                    onOpen={handleOpenTask}
                  />
                ))
              )}
            </div>

            {/* Desktop 3-Column Glass Board */}
            <div
              data-tour="columns-desktop"
              className="hidden md:grid md:grid-cols-3 gap-3 lg:gap-4 pt-2 items-start"
            >
              {COLUMNS.map((col) => {
                const colTasks = tasksByStatus[col.id];
                const isOver = dragOverCol === col.id;
                return (
                  <div
                    key={col.id}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverCol(col.id);
                    }}
                    onDragLeave={() => setDragOverCol(null)}
                    onDrop={(e) => handleDrop(e, col.id)}
                    className={`glass-surface rounded-3xl transition min-h-[65vh] flex flex-col ${
                      isOver ? "ring-2 ring-zinc-900/25 bg-white/75" : ""
                    }`}
                  >
                    <div className="px-4 py-3.5 flex items-center justify-between border-b border-white/60">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full ${col.dotColor}`}
                        />
                        <h2 className="font-semibold text-sm text-zinc-800">
                          {col.title}
                        </h2>
                      </div>
                      <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-white/80 text-zinc-600">
                        {colTasks.length}
                      </span>
                    </div>

                    <div className="p-3 space-y-3 flex-1">
                      {colTasks.length === 0 ? (
                        <div className="p-6 text-center text-xs text-zinc-400 border border-dashed border-zinc-300/70 rounded-2xl">
                          Перетягніть задачу сюди
                        </div>
                      ) : (
                        colTasks.map((task) => (
                          <TaskCard
                            key={task.id}
                            task={task}
                            currentUserId={user.id}
                            onMove={handleMoveTask}
                            onPauseAction={handlePauseAction}
                            onOpen={handleOpenTask}
                            onDragStart={handleDragStart}
                          />
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </main>

      {/* Mobile Floating Glass Action Button */}
      <div className="md:hidden fixed bottom-5 right-4 z-30 flex items-center gap-2">
        <button
          type="button"
          data-tour="create-task-mobile"
          onClick={() => setTaskModal({ mode: "create" })}
          className="inline-flex items-center gap-2 px-4 py-3.5 rounded-full bg-zinc-900 hover:bg-zinc-800 active:scale-[0.97] text-white font-medium text-sm shadow-xl shadow-zinc-900/25 transition"
        >
          <Plus className="w-4 h-4" />
          Створити задачу
        </button>
      </div>

      {/* Modals & Drawers */}
      {taskModal && (
        <TaskModal
          mode={taskModal.mode}
          currentUser={user}
          users={users}
          initialDepartment={selectedDept}
          task={taskModal.task}
          handoffSource={taskModal.handoffSource}
          autoStartVoice={taskModal.autoStartVoice}
          aiVoiceEnabled={aiVoiceEnabled}
          onAskAboutTask={(t) => {
            setTaskModal(null);
            setChatInitialThreadId(
              user.role === "admin" ? t.assigned_to : null
            );
            setChatInitialDraft(`📌 По задачі «${t.title}»: `);
            setShowAdminChat(true);
          }}
          onClose={() => setTaskModal(null)}
          onSaved={() => {
            fetchData(false);
            showToast(
              taskModal.mode === "edit" ? "Зміни збережено" : "Задачу створено"
            );
          }}
        />
      )}

      {showMorningModal && (
        <MorningPlanModal
          currentUser={user}
          aiVoiceEnabled={aiVoiceEnabled}
          onClose={() => setShowMorningModal(false)}
          onCreated={() => {
            setSelectedDept(user.department);
            setMobileColumn("todo");
            fetchData(false);
            showToast("Ранковий план додано у «Виконати»");
          }}
        />
      )}

      {showAnalytics && (
        <AnalyticsModal
          isAdmin={user.role === "admin"}
          onClose={() => setShowAnalytics(false)}
        />
      )}

      {showDailyReport && user.role === "admin" && (
        <DailyReportModal
          tasks={tasks}
          users={users}
          onClose={() => setShowDailyReport(false)}
        />
      )}

      {showArchive && (
        <ArchiveModal
          archivedTasks={archivedTasks}
          visibleDepartments={visibleDepartments}
          onOpenTask={(task) => {
            setShowArchive(false);
            handleOpenTask(task);
          }}
          onRestoreToWork={(taskId) => {
            handleMoveTask(taskId, "in_progress");
            setShowArchive(false);
          }}
          onClose={() => setShowArchive(false)}
        />
      )}

      {showAdminModal && user.role === "admin" && (
        <AdminModal
          currentUser={user}
          users={users}
          onClose={() => setShowAdminModal(false)}
          onUsersChanged={() => fetchData(false)}
        />
      )}

      {showProfileModal && (
        <ProfileModal
          user={user}
          vapidPublicKey={vapidPublicKey}
          telegramBotUsername={telegramBotUsername}
          largeMode={largeMode}
          onToggleLargeMode={handleToggleLargeMode}
          onClose={() => setShowProfileModal(false)}
          onOpenSupport={() => setShowSupport(true)}
          onUpdated={(u) => setUser(u)}
          onLogout={handleLogout}
        />
      )}

      {showNotifications && (
        <NotificationsDrawer
          notifications={notifications}
          onClose={() => setShowNotifications(false)}
          onMarkAllRead={handleMarkAllRead}
          onSelectNotification={handleSelectNotification}
        />
      )}

      {showActivityLog && (
        <ActivityLogModal
          currentUser={user}
          onClose={() => setShowActivityLog(false)}
          onRestored={() => {
            fetchData(false);
            showToast("Задачу відновлено у «Виконати»");
          }}
        />
      )}

      {showTeamPresence && (
        <TeamPresenceModal
          department={selectedDept}
          users={users}
          tasks={activeTasks}
          currentUserId={user.id}
          onSelectUser={(uid) => setFilterUserId(uid)}
          onClose={() => setShowTeamPresence(false)}
        />
      )}

      {showOrdersTracker && user.username === "it_dev" && (
        <OrdersTrackerModal onClose={() => setShowOrdersTracker(false)} />
      )}

      {showSupport && (
        <SupportModal
          currentUser={user}
          aiVoiceEnabled={aiVoiceEnabled}
          onClose={() => setShowSupport(false)}
          onSubmitted={(msg) => showToast(msg)}
        />
      )}

      {announcementOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!announcementBody.trim() || announcementSending) return;
              setAnnouncementSending(true);
              try {
                const res = await fetch("/api/announcements", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(
                    announcementTarget === "users"
                      ? { user_ids: announcementUserIds, body: announcementBody.trim() }
                      : { department: announcementDept, body: announcementBody.trim() }
                  ),
                });
                const data = await res.json();
                if (res.ok) {
                  showToast(`Оголошення надіслано (${data.count ?? 0})`);
                  setAnnouncementBody("");
                  setAnnouncementUserIds([]);
                  setAnnouncementOpen(false);
                } else {
                  showToast(data.error || "Помилка відправки");
                }
              } finally {
                setAnnouncementSending(false);
              }
            }}
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-900 flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-blue-600" />
                Написати оголошення
              </h3>
              <button
                type="button"
                onClick={() => setAnnouncementOpen(false)}
                className="text-zinc-400 hover:text-zinc-700 text-sm"
              >
                ✕
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAnnouncementTarget("department")}
                className={`flex-1 py-1.5 rounded-xl text-xs font-semibold border transition ${
                  announcementTarget === "department"
                    ? "bg-blue-600 border-blue-600 text-white"
                    : "border-zinc-200 text-zinc-600 hover:bg-zinc-50"
                }`}
              >
                Відділу
              </button>
              <button
                type="button"
                onClick={() => setAnnouncementTarget("users")}
                className={`flex-1 py-1.5 rounded-xl text-xs font-semibold border transition ${
                  announcementTarget === "users"
                    ? "bg-blue-600 border-blue-600 text-white"
                    : "border-zinc-200 text-zinc-600 hover:bg-zinc-50"
                }`}
              >
                Конкретним людям ({announcementUserIds.length})
              </button>
            </div>
            {announcementTarget === "department" ? (
              <div>
                <label className="block text-xs font-medium text-zinc-600 mb-1">
                  Кому надіслати (відділ)
                </label>
                <select
                  value={announcementDept}
                  onChange={(e) => setAnnouncementDept(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-300 bg-white text-sm text-zinc-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="all">Усі відділи</option>
                  {DEPARTMENTS.filter((d) => d.id !== "production").map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-zinc-600 mb-1">
                  Оберіть працівників
                </label>
                <input
                  type="text"
                  value={announcementUserQuery}
                  onChange={(e) => setAnnouncementUserQuery(e.target.value)}
                  placeholder="Пошук за ПІБ..."
                  className="w-full mb-2 px-3 py-1.5 rounded-xl border border-zinc-300 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <div className="max-h-40 overflow-y-auto rounded-xl border border-zinc-200 divide-y divide-zinc-100">
                  {users
                    .filter(
                      (u) =>
                        u.id !== user.id &&
                        u.full_name
                          .toLowerCase()
                          .includes(announcementUserQuery.trim().toLowerCase())
                    )
                    .map((u) => {
                      const checked = announcementUserIds.includes(u.id);
                      return (
                        <label
                          key={u.id}
                          className="flex items-center gap-2.5 px-3 py-2 text-sm text-zinc-800 hover:bg-zinc-50 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setAnnouncementUserIds((prev) =>
                                checked
                                  ? prev.filter((id) => id !== u.id)
                                  : [...prev, u.id]
                              )
                            }
                            className="rounded border-zinc-300 text-blue-600 focus:ring-blue-500"
                          />
                          <span className="truncate">{u.full_name}</span>
                        </label>
                      );
                    })}
                </div>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-zinc-600 mb-1">
                Текст оголошення
              </label>
              <textarea
                rows={4}
                required
                value={announcementBody}
                onChange={(e) => setAnnouncementBody(e.target.value)}
                placeholder="Напишіть оголошення для колег..."
                className="w-full px-3 py-2 rounded-xl border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAnnouncementOpen(false)}
                className="px-4 py-2 rounded-xl border border-zinc-200 text-xs font-medium text-zinc-600 hover:bg-zinc-50"
              >
                Скасувати
              </button>
              <button
                type="submit"
                disabled={
                  announcementSending ||
                  !announcementBody.trim() ||
                  (announcementTarget === "users" && announcementUserIds.length === 0)
                }
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {announcementSending ? "Надсилання..." : "Надіслати"}
              </button>
            </div>
          </form>
        </div>
      )}

      {showAdminChat && (
        <AdminChatModal
          currentUser={user}
          users={users}
          aiVoiceEnabled={aiVoiceEnabled}
          initialThreadUserId={chatInitialThreadId}
          initialDraft={chatInitialDraft}
          onUnreadChanged={(c) => setUnreadChatCount(c)}
          onClose={() => {
            setShowAdminChat(false);
            setChatInitialThreadId(null);
            setChatInitialDraft("");
            fetchData(false);
          }}
        />
      )}

      {showGuide && (
        <GuideModal
          onClose={() => setShowGuide(false)}
          onOpenSupport={() => setShowSupport(true)}
          onStartOnboarding={() => {
            setViewMode("board");
            setShowOnboarding(true);
          }}
        />
      )}

      {showOnboarding && (
        <OnboardingTour
          user={user}
          vapidPublicKey={vapidPublicKey}
          aiVoiceEnabled={aiVoiceEnabled}
          largeMode={largeMode}
          onToggleLargeMode={handleToggleLargeMode}
          onComplete={() => {
            localStorage.setItem(`kanban_onboarding_v2_done_${user.id}`, "1");
            setOnboardingCompleted(true);
            setShowOnboarding(false);
            fetch("/api/auth/onboarding", { method: "POST" }).catch(() => {});
            showToast("Навчання завершено! Гарної роботи!");
          }}
        />
      )}

      {/* Reassuring Toast Feedback */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-zinc-900/95 text-white text-xs sm:text-sm font-medium shadow-xl flex items-center gap-2 backdrop-blur-md">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
