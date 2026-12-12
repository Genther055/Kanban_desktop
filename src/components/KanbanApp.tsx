"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bell,
  Plus,
  Sun,
  Shield,
  Search,
  RefreshCw,
  LayoutGrid,
  User as UserIcon,
  Mic,
  History,
} from "lucide-react";
import {
  COLUMNS,
  DEPARTMENT_MAP,
  DEPARTMENTS,
  DepartmentId,
  isValidDepartment,
  NotificationRecord,
  SafeUser,
  TaskStatus,
  TaskWithUsers,
} from "@/lib/types";
import { isTodayIso } from "@/lib/time";
import { LoginView } from "./LoginView";
import { TaskCard } from "./TaskCard";
import { TaskModal } from "./TaskModal";
import { MorningPlanModal } from "./MorningPlanModal";
import { AdminModal } from "./AdminModal";
import { ProfileModal } from "./ProfileModal";
import { NotificationsDrawer } from "./NotificationsDrawer";
import { ActivityLogModal } from "./ActivityLogModal";

export function KanbanApp() {
  const [authLoaded, setAuthLoaded] = useState(false);
  const [user, setUser] = useState<SafeUser | null>(null);
  const [storageMode, setStorageMode] = useState<"supabase" | "local">("local");
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [telegramBotUsername, setTelegramBotUsername] = useState<string | null>(
    null
  );

  const [users, setUsers] = useState<SafeUser[]>([]);
  const [tasks, setTasks] = useState<TaskWithUsers[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  // Board UI state
  const [selectedDept, setSelectedDept] = useState<DepartmentId>("design");
  const [mobileColumn, setMobileColumn] = useState<TaskStatus>("todo");
  const [onlyMine, setOnlyMine] = useState(false);
  const [dateFilter, setDateFilter] = useState<"all" | "today">("all");
  const [search, setSearch] = useState("");
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);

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

  // Register Service Worker for PWA & Push
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  // Load auth session
  useEffect(() => {
    async function loadMe() {
      try {
        const res = await fetch("/api/auth/me");
        const data = await res.json();
        setStorageMode(data.storageMode || "local");
        setVapidPublicKey(data.vapidPublicKey || null);
        setTelegramBotUsername(data.telegramBotUsername || null);
        if (data.user) {
          setUser(data.user);
          const allowed = new Set<DepartmentId>([data.user.department]);
          if (data.user.secondary_department) {
            allowed.add(data.user.secondary_department);
          }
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
        }
      } finally {
        setAuthLoaded(true);
      }
    }
    loadMe();
  }, []);

  const fetchData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setRefreshing(true);
    try {
      const [tasksRes, usersRes, notifRes] = await Promise.all([
        fetch("/api/tasks"),
        fetch("/api/users"),
        fetch("/api/notifications"),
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
    } finally {
      if (showSpinner) setRefreshing(false);
    }
  }, []);

  // Fetch on login + poll every 10s + refresh on tab focus
  useEffect(() => {
    if (!user) return;
    fetchData(false);

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchData(false);
      }
    }, 10_000);

    const onFocus = () => fetchData(false);
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [user, fetchData]);

  // Move task status (optimistic update)
  async function handleMoveTask(taskId: string, newStatus: TaskStatus) {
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
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? data.task : t))
      );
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
        prev.map((item) => (item.id === n.id ? { ...item, is_read: true } : item))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    setShowNotifications(false);
    if (n.task_id) {
      const found = tasks.find((t) => t.id === n.task_id);
      if (found) {
        setSelectedDept(found.department);
        setMobileColumn(found.status);
        setTaskModal({ mode: "edit", task: found });
      }
    }
  }

  // Departments visible to current user (admin sees all; employee sees own + secondary)
  const visibleDepartments = useMemo(() => {
    if (!user) return DEPARTMENTS;
    if (user.role === "admin") return DEPARTMENTS;
    return DEPARTMENTS.filter(
      (d) => d.id === user.department || d.id === user.secondary_department
    );
  }, [user]);

  // Active task count per department (todo + in_progress)
  const deptCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const d of visibleDepartments) map[d.id] = 0;
    for (const t of tasks) {
      if (t.status !== "done") {
        map[t.department] = (map[t.department] || 0) + 1;
      }
    }
    return map;
  }, [tasks, visibleDepartments]);

  // Filtered tasks for current department
  const visibleTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (t.department !== selectedDept) return false;
      if (onlyMine && user && t.assigned_to !== user.id) return false;
      if (dateFilter === "today" && !isTodayIso(t.created_at)) return false;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !t.description.toLowerCase().includes(q) &&
        !t.assignee_name.toLowerCase().includes(q) &&
        !t.creator_name.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [tasks, selectedDept, onlyMine, user, dateFilter, search]);

  const tasksByStatus = useMemo(() => {
    const grouped: Record<TaskStatus, TaskWithUsers[]> = {
      todo: [],
      in_progress: [],
      done: [],
    };
    for (const t of visibleTasks) {
      grouped[t.status].push(t);
    }
    return grouped;
  }, [visibleTasks]);

  if (!authLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-sm text-slate-500 animate-pulse">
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
        }}
      />
    );
  }

  const activeDeptInfo = DEPARTMENT_MAP[selectedDept];

  return (
    <div className="min-h-screen flex flex-col bg-slate-100/80 pb-20 lg:pb-6">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 shadow-2xs">
        <div className="max-w-7xl mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <LayoutGrid className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm sm:text-base text-slate-900 leading-tight truncate">
                Канбан
              </div>
              <div className="text-[11px] text-slate-500 truncate hidden sm:block">
                {user.full_name} · {DEPARTMENT_MAP[user.department].name}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setShowMorningModal(true)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs sm:text-sm font-semibold transition"
              title="Швидко внести ранковий список задач"
            >
              <Sun className="w-4 h-4 text-amber-600 shrink-0" />
              <span>План на день</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setTaskModal({ mode: "create", autoStartVoice: true })
              }
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-sm font-semibold transition"
              title="Надиктувати нову задачу голосом"
            >
              <Mic className="w-4 h-4" />
              Голосом
            </button>

            <button
              type="button"
              onClick={() => setTaskModal({ mode: "create" })}
              className="hidden lg:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Нова задача
            </button>

            <button
              type="button"
              onClick={() => setShowActivityLog(true)}
              className="p-2 rounded-xl text-slate-600 hover:bg-slate-100 transition"
              title="Журнал активності (включно з видаленими)"
            >
              <History className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setShowNotifications(true)}
              className="relative p-2 rounded-xl text-slate-600 hover:bg-slate-100 transition"
              title="Сповіщення"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>

            {user.role === "admin" && (
              <button
                type="button"
                onClick={() => setShowAdminModal(true)}
                className="p-2 rounded-xl text-slate-600 hover:bg-slate-100 transition"
                title="Адмін-панель (працівники)"
              >
                <Shield className="w-5 h-5 text-blue-600" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowProfileModal(true)}
              className="p-2 rounded-xl text-slate-600 hover:bg-slate-100 transition"
              title="Профіль та сповіщення"
            >
              <UserIcon className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Horizontal Department Switcher */}
        <div className="border-t border-slate-100 bg-white">
          <div className="max-w-7xl mx-auto px-3 sm:px-5 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {visibleDepartments.map((dept) => {
              const active = selectedDept === dept.id;
              const count = deptCounts[dept.id] || 0;
              const isMyDept = user.department === dept.id;
              return (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() => setSelectedDept(dept.id)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs sm:text-sm font-medium transition border ${
                    active
                      ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: dept.color }}
                  />
                  <span>{dept.name}</span>
                  {isMyDept && !active && (
                    <span className="text-[10px] text-blue-600 font-semibold">
                      •
                    </span>
                  )}
                  {count > 0 && (
                    <span
                      className={`text-[11px] font-semibold px-1.5 py-0.2 rounded-full ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-slate-200/80 text-slate-700"
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Filter Bar */}
      <div className="max-w-7xl w-full mx-auto px-3 sm:px-5 pt-3 pb-2 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[160px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Пошук у відділі «${activeDeptInfo.name}»...`}
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              setDateFilter(dateFilter === "today" ? "all" : "today")
            }
            className={`px-3 py-2 rounded-xl text-xs font-medium border transition ${
              dateFilter === "today"
                ? "bg-blue-600 text-white border-blue-600"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            {dateFilter === "today" ? "За сьогодні" : "Усі дні"}
          </button>

          <button
            type="button"
            onClick={() => setOnlyMine((v) => !v)}
            className={`px-3 py-2 rounded-xl text-xs font-medium border transition ${
              onlyMine
                ? "bg-blue-600 text-white border-blue-600"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            Тільки мої
          </button>

          <button
            type="button"
            onClick={() => fetchData(true)}
            title="Оновити дошку"
            className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
          >
            <RefreshCw
              className={`w-4 h-4 ${refreshing ? "animate-spin text-blue-600" : ""}`}
            />
          </button>
        </div>
      </div>

      {/* Mobile Column Switcher (< lg) */}
      <div className="lg:hidden sticky top-[106px] z-20 bg-slate-100/95 backdrop-blur-xs px-3 py-2">
        <div className="grid grid-cols-3 gap-1.5 bg-slate-200/70 p-1 rounded-xl">
          {COLUMNS.map((col) => {
            const active = mobileColumn === col.id;
            const count = tasksByStatus[col.id].length;
            return (
              <button
                key={col.id}
                type="button"
                onClick={() => setMobileColumn(col.id)}
                className={`py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                  active
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600"
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${col.dotColor}`} />
                <span className="truncate">{col.title}</span>
                <span
                  className={`text-[11px] px-1.5 rounded-full ${
                    active
                      ? "bg-slate-100 text-slate-800"
                      : "bg-slate-300/60 text-slate-600"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Board Area */}
      <main className="max-w-7xl w-full mx-auto px-3 sm:px-5 flex-1">
        {/* Mobile Single Column View */}
        <div className="lg:hidden space-y-2.5 pt-1">
          {tasksByStatus[mobileColumn].length === 0 ? (
            <div className="bg-white/70 border border-dashed border-slate-300 rounded-2xl p-8 text-center text-sm text-slate-400">
              У колонці «{COLUMNS.find((c) => c.id === mobileColumn)?.title}» поки порожньо
            </div>
          ) : (
            tasksByStatus[mobileColumn].map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                currentUserId={user.id}
                onMove={handleMoveTask}
                onOpen={(t) => setTaskModal({ mode: "edit", task: t })}
              />
            ))
          )}
        </div>

        {/* Desktop 3-Column Drag-and-Drop Board */}
        <div className="hidden lg:grid lg:grid-cols-3 gap-4 pt-2 items-start">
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
                className={`rounded-2xl border transition min-h-[65vh] flex flex-col ${
                  isOver
                    ? "bg-blue-50/70 border-blue-400 ring-2 ring-blue-200"
                    : "bg-slate-200/50 border-slate-200/80"
                }`}
              >
                <div
                  className={`px-4 py-3 rounded-t-2xl flex items-center justify-between border-b border-slate-200/70 ${col.headerBg}`}
                >
                  <div className="flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full ${col.dotColor}`} />
                    <h2 className={`font-bold text-sm ${col.headerText}`}>
                      {col.title}
                    </h2>
                  </div>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-white/80 text-slate-700">
                    {colTasks.length}
                  </span>
                </div>

                <div className="p-3 space-y-2.5 flex-1">
                  {colTasks.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400 border border-dashed border-slate-300/80 rounded-xl">
                      Перетягніть задачу сюди
                    </div>
                  ) : (
                    colTasks.map((task) => (
                      <TaskCard
                        key={task.id}
                        task={task}
                        currentUserId={user.id}
                        onMove={handleMoveTask}
                        onOpen={(t) => setTaskModal({ mode: "edit", task: t })}
                        onDragStart={handleDragStart}
                      />
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </main>

      {/* Mobile Floating Action Buttons */}
      <div className="lg:hidden fixed bottom-5 right-4 z-30 flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => setTaskModal({ mode: "create", autoStartVoice: true })}
          title="Надиктувати нову задачу голосом"
          className="w-13 h-13 rounded-2xl bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white flex items-center justify-center shadow-xl shadow-rose-600/30"
        >
          <Mic className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => setTaskModal({ mode: "create" })}
          className="inline-flex items-center gap-2 px-4 py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-semibold text-sm shadow-xl shadow-blue-600/30"
        >
          <Plus className="w-5 h-5" />
          Нова задача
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
          onClose={() => setTaskModal(null)}
          onSaved={() => fetchData(false)}
        />
      )}

      {showMorningModal && (
        <MorningPlanModal
          currentUser={user}
          onClose={() => setShowMorningModal(false)}
          onCreated={() => {
            setSelectedDept(user.department);
            setMobileColumn("todo");
            fetchData(false);
          }}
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
          onClose={() => setShowProfileModal(false)}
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
          onRestored={() => fetchData(false)}
        />
      )}
    </div>
  );
}
