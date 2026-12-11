"use client";

import React, { useMemo, useState } from "react";
import { X, Trash2, Flame, Clock, Send } from "lucide-react";
import {
  DEPARTMENTS,
  DepartmentId,
  SafeUser,
  TaskPriority,
  TaskStatus,
  TaskWithUsers,
} from "@/lib/types";
import { formatDuration, formatFullDateTime } from "@/lib/time";

interface TaskModalProps {
  mode: "create" | "edit" | "handoff";
  currentUser: SafeUser;
  users: SafeUser[];
  initialDepartment: DepartmentId;
  task?: TaskWithUsers | null;
  handoffSource?: TaskWithUsers | null;
  onClose: () => void;
  onSaved: () => void;
}

export function TaskModal({
  mode,
  currentUser,
  users,
  initialDepartment,
  task,
  handoffSource,
  onClose,
  onSaved,
}: TaskModalProps) {
  const [title, setTitle] = useState(
    mode === "edit" && task
      ? task.title
      : mode === "handoff" && handoffSource
        ? `Далі по задачі: ${handoffSource.title}`
        : ""
  );
  const [description, setDescription] = useState(
    mode === "edit" && task
      ? task.description
      : mode === "handoff" && handoffSource
        ? `Передано від ${currentUser.full_name} після задачі «${handoffSource.title}».`
        : ""
  );
  const [assignedTo, setAssignedTo] = useState(
    mode === "edit" && task
      ? task.assigned_to
      : mode === "handoff"
        ? ""
        : currentUser.id
  );
  const [department, setDepartment] = useState<DepartmentId>(
    mode === "edit" && task ? task.department : initialDepartment
  );
  const [priority, setPriority] = useState<TaskPriority>(
    mode === "edit" && task ? task.priority : "normal"
  );
  const [status, setStatus] = useState<TaskStatus>(
    mode === "edit" && task ? task.status : "todo"
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const usersByDept = useMemo(() => {
    return DEPARTMENTS.map((dept) => ({
      dept,
      members: users.filter((u) => u.is_active && u.department === dept.id),
    })).filter((g) => g.members.length > 0);
  }, [users]);

  function handleAssigneeChange(newUserId: string) {
    setAssignedTo(newUserId);
    const chosen = users.find((u) => u.id === newUserId);
    if (chosen) {
      setDepartment(chosen.department);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError("Введіть назву задачі");
      return;
    }
    if (!assignedTo) {
      setError("Оберіть працівника, кому призначити задачу");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const url =
        mode === "edit" && task ? `/api/tasks/${task.id}` : "/api/tasks";
      const method = mode === "edit" ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          department,
          assigned_to: assignedTo,
          priority,
          ...(mode === "edit" ? { status } : {}),
          ...(mode === "handoff" && handoffSource
            ? { source_task_id: handoffSource.id }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Помилка збереження");
      } else {
        onSaved();
        onClose();
      }
    } catch {
      setError("Помилка з'єднання з сервером");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!task) return;
    if (!confirm("Видалити цю задачу?")) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, { method: "DELETE" });
      if (res.ok) {
        onSaved();
        onClose();
      } else {
        const data = await res.json();
        setError(data.error || "Не вдалося видалити");
      }
    } finally {
      setSaving(false);
    }
  }

  const canDelete =
    mode === "edit" &&
    task &&
    (currentUser.role === "admin" ||
      task.created_by === currentUser.id ||
      task.assigned_to === currentUser.id);

  const willNotifyOther = assignedTo && assignedTo !== currentUser.id;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h2 className="text-lg font-bold text-slate-900">
            {mode === "edit"
              ? "Деталі задачі"
              : mode === "handoff"
                ? "Передати задачу колезі"
                : "Нова задача"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form
          onSubmit={handleSubmit}
          className="p-5 space-y-4 overflow-y-auto flex-1"
        >
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Що потрібно зробити *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Наприклад: Підготувати макет для замовлення #415"
              required
              autoFocus
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-base focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Коментар / деталі
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Розміри, тираж, номер замовлення або примітка..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Кому призначити *
              </label>
              <select
                value={assignedTo}
                onChange={(e) => handleAssigneeChange(e.target.value)}
                required
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">— Оберіть працівника —</option>
                {usersByDept.map(({ dept, members }) => (
                  <optgroup key={dept.id} label={dept.name}>
                    {members.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.full_name}
                        {u.id === currentUser.id ? " (Ви)" : ""}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Дошка відділу
              </label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value as DepartmentId)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Priority & Status */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() =>
                setPriority(priority === "urgent" ? "normal" : "urgent")
              }
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-sm font-medium transition ${
                priority === "urgent"
                  ? "bg-rose-50 border-rose-300 text-rose-700"
                  : "bg-white border-slate-300 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Flame className="w-4 h-4" />
              {priority === "urgent" ? "Термінова задача" : "Позначити терміновою"}
            </button>

            {mode === "edit" && (
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="todo">Виконати</option>
                <option value="in_progress">В роботі</option>
                <option value="done">Готово</option>
              </select>
            )}
          </div>

          {willNotifyOther && mode !== "edit" && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800">
              <Send className="w-4 h-4 shrink-0 text-blue-600" />
              <span>
                Обраному працівнику автоматично прийде сповіщення на телефон про нову задачу.
              </span>
            </div>
          )}

          {/* Time audit info when editing */}
          {mode === "edit" && task && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs text-slate-600">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700 mb-1">
                <Clock className="w-3.5 h-3.5" />
                Облік часу та авторство
              </div>
              <div>
                <span className="text-slate-400">Автор:</span>{" "}
                <span className="font-medium text-slate-800">
                  {task.creator_name}
                </span>
              </div>
              <div>
                <span className="text-slate-400">Створено:</span>{" "}
                {formatFullDateTime(task.created_at)}
              </div>
              {task.started_at && (
                <div>
                  <span className="text-slate-400">Взято в роботу:</span>{" "}
                  {formatFullDateTime(task.started_at)}
                </div>
              )}
              {task.completed_at && (
                <div>
                  <span className="text-slate-400">Завершено:</span>{" "}
                  {formatFullDateTime(task.completed_at)}{" "}
                  {task.started_at && (
                    <span className="text-emerald-700 font-medium">
                      (у роботі: {formatDuration(task.started_at, task.completed_at)})
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {error}
            </div>
          )}

          {/* Footer actions */}
          <div className="flex items-center justify-between gap-2 pt-2">
            {canDelete ? (
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-rose-600 hover:bg-rose-50 text-sm font-medium transition"
              >
                <Trash2 className="w-4 h-4" />
                Видалити
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
              >
                Скасувати
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm disabled:opacity-60"
              >
                {saving
                  ? "Збереження..."
                  : mode === "edit"
                    ? "Зберегти"
                    : mode === "handoff"
                      ? "Передати задачу"
                      : "Створити"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
