"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  Trash2,
  Flame,
  Clock,
  Send,
  Mic,
  MicOff,
  Loader2,
  CalendarClock,
  Pencil,
  UserCheck,
} from "lucide-react";
import {
  DEPARTMENTS,
  DepartmentId,
  SafeUser,
  TaskPriority,
  TaskStatus,
  TaskWithUsers,
} from "@/lib/types";
import { formatDuration, formatFullDateTime } from "@/lib/time";
import {
  AiTranscribeSingleResult,
  useAiAudioRecorder,
  useVoiceRecognition,
} from "@/lib/voice";

interface TaskModalProps {
  mode: "create" | "edit" | "handoff";
  currentUser: SafeUser;
  users: SafeUser[];
  initialDepartment: DepartmentId;
  task?: TaskWithUsers | null;
  handoffSource?: TaskWithUsers | null;
  autoStartVoice?: boolean;
  aiVoiceEnabled?: boolean;
  onClose: () => void;
  onSaved: () => void;
}

function toLocalDateTimeInput(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function makePresetDateTime(daysOffset: number, hour: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  d.setHours(hour, 0, 0, 0);
  return toLocalDateTimeInput(d.toISOString());
}

export function TaskModal({
  mode,
  currentUser,
  users,
  initialDepartment,
  task,
  handoffSource,
  autoStartVoice = false,
  aiVoiceEnabled = false,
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
  const [dueAtInput, setDueAtInput] = useState<string>(
    mode === "edit" && task ? toLocalDateTimeInput(task.due_at) : ""
  );
  const [isEditing, setIsEditing] = useState<boolean>(mode !== "edit");
  const [voiceTarget, setVoiceTarget] = useState<"title" | "description">(
    "title"
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const voiceTargetRef = useRef(voiceTarget);
  useEffect(() => {
    voiceTargetRef.current = voiceTarget;
  }, [voiceTarget]);

  const handleVoiceSegment = useCallback((segment: string) => {
    const clean = segment.trim();
    if (!clean) return;
    const formatted = clean.charAt(0).toUpperCase() + clean.slice(1);
    if (voiceTargetRef.current === "title") {
      setTitle((prev) => (prev.trim() ? `${prev.trim()} ${clean}` : formatted));
    } else {
      setDescription((prev) =>
        prev.trim() ? `${prev.trim()} ${clean}` : formatted
      );
    }
  }, []);

  const handleAiResult = useCallback(
    (res: AiTranscribeSingleResult) => {
      if (res.title) setTitle(res.title);
      if (res.description) setDescription(res.description);
      if (res.priority === "urgent") setPriority("urgent");
      if (res.assigneeId) {
        setAssignedTo(res.assigneeId);
        const found = users.find((u) => u.id === res.assigneeId);
        if (found) setDepartment(found.department);
      }
    },
    [users]
  );

  const voice = useVoiceRecognition({
    keepAlive: true,
    onCommit: handleVoiceSegment,
  });

  const aiVoice = useAiAudioRecorder({
    mode: "single",
    onSingleResult: handleAiResult,
  });

  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (autoStartVoice && !autoStartedRef.current) {
      autoStartedRef.current = true;
      setVoiceTarget("title");
      const timer = setTimeout(() => {
        if (aiVoiceEnabled) {
          aiVoice.start();
        } else {
          voice.start();
        }
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [autoStartVoice, aiVoiceEnabled, aiVoice, voice]);

  function toggleVoiceFor(target: "title" | "description") {
    if (aiVoiceEnabled && target === "title") {
      aiVoice.toggle();
      return;
    }
    if (voice.listening && voiceTarget === target) {
      voice.stop();
      return;
    }
    setVoiceTarget(target);
    voiceTargetRef.current = target;
    voice.start();
  }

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
    const finalTitle =
      voice.listening && voiceTarget === "title" && voice.interimText.trim()
        ? [title.trim(), voice.interimText.trim()].filter(Boolean).join(" ")
        : title.trim();
    const finalDesc =
      voice.listening &&
      voiceTarget === "description" &&
      voice.interimText.trim()
        ? [description.trim(), voice.interimText.trim()]
            .filter(Boolean)
            .join(" ")
        : description.trim();
    if (voice.listening) voice.stop();
    if (!finalTitle) {
      setError("Введіть або продиктуйте назву задачі");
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
          title: finalTitle,
          description: finalDesc,
          department,
          assigned_to: assignedTo,
          priority,
          due_at: dueAtInput ? new Date(dueAtInput).toISOString() : null,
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
    if (
      !confirm(
        "Видалити цю задачу? Запис про видалення збережеться в журналі активності."
      )
    ) {
      return;
    }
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
    Boolean(task) &&
    (currentUser.role === "admin" ||
      task!.department === currentUser.department ||
      task!.department === currentUser.secondary_department ||
      task!.created_by === currentUser.id ||
      task!.assigned_to === currentUser.id);

  const willNotifyOther = assignedTo && assignedTo !== currentUser.id;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/30 backdrop-blur-md p-0 sm:p-4">
      <div className="w-full sm:max-w-lg glass-modal rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h2 className="text-lg font-bold text-slate-900">
            {mode === "edit"
              ? isEditing
                ? "Редагування задачі"
                : "Деталі задачі"
              : mode === "handoff"
                ? "Передати задачу колезі"
                : "Нова задача"}
          </h2>
          <button
            type="button"
            onClick={() => {
              voice.stop();
              aiVoice.stop();
              onClose();
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Read-Only View Mode (when opening an existing task) */}
        {mode === "edit" && task && !isEditing ? (
          <div className="p-5 space-y-4 overflow-y-auto flex-1">
            <div className="space-y-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`inline-flex items-center gap-1.5 text-sm font-bold px-3.5 py-1.5 rounded-xl shadow-xs ${
                    task.status === "done"
                      ? "bg-emerald-600 text-white"
                      : task.status === "in_progress"
                        ? "bg-sky-600 text-white"
                        : "bg-zinc-800 text-white"
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-white/90" />
                  {task.status === "done"
                    ? "Готово"
                    : task.status === "in_progress"
                      ? "В роботі"
                      : "Виконати"}
                </span>
                {task.priority === "urgent" && (
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold px-3.5 py-1.5 rounded-xl bg-rose-600 text-white shadow-xs">
                    <Flame className="w-4 h-4 fill-current" />
                    ТЕРМІНОВО
                  </span>
                )}
              </div>

              <h3 className="text-lg font-bold text-slate-900 leading-snug break-words">
                {task.title}
              </h3>

              {task.description ? (
                <p className="text-sm text-slate-700 whitespace-pre-wrap break-words bg-white/75 border border-slate-200/80 rounded-2xl p-3.5 leading-relaxed">
                  {task.description}
                </p>
              ) : (
                <p className="text-xs text-slate-400 italic">
                  Коментар не додано
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-white/75 border border-slate-200/70">
                <div className="text-slate-400 mb-0.5">Виконавець</div>
                <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  {task.assignee_name}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-white/75 border border-slate-200/70">
                <div className="text-slate-400 mb-0.5">Відділ</div>
                <div className="font-semibold text-slate-900">
                  {DEPARTMENTS.find((d) => d.id === task.department)?.name ??
                    task.department}
                </div>
              </div>
            </div>

            {task.due_at && (
              <div className="p-3 rounded-xl bg-indigo-50/80 border border-indigo-200/70 text-xs text-indigo-900 flex items-center gap-2 font-medium">
                <CalendarClock className="w-4 h-4 text-indigo-600 shrink-0" />
                Дедлайн: {formatFullDateTime(task.due_at)}
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200 space-y-1.5 text-xs text-slate-600">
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
              {task.created_by !== task.assigned_to && (
                <div>
                  <span className="text-slate-400">Переглянуто виконавцем:</span>{" "}
                  {task.seen_at ? (
                    <span className="text-sky-700 font-medium">
                      ✓✓ {formatFullDateTime(task.seen_at)}
                    </span>
                  ) : task.status !== "todo" ? (
                    <span className="text-sky-700 font-medium">
                      ✓✓ Взято в роботу
                    </span>
                  ) : (
                    <span className="text-slate-400">✓ Ще не переглянуто</span>
                  )}
                </div>
              )}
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
                      (у роботі:{" "}
                      {formatDuration(task.started_at, task.completed_at)})
                    </span>
                  )}
                </div>
              )}
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
                {error}
              </div>
            )}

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
                  onClick={() => setIsEditing(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-semibold shadow-sm transition"
                >
                  <Pencil className="w-4 h-4" />
                  Змінити
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* Edit / Create Form */
          <form
            onSubmit={handleSubmit}
            className="p-5 space-y-4 overflow-y-auto flex-1"
          >
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-medium text-slate-700">
                Що потрібно зробити *
              </label>
              <button
                type="button"
                disabled={aiVoiceEnabled && aiVoice.processing}
                onClick={() => toggleVoiceFor("title")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                  (aiVoiceEnabled ? aiVoice.recording : voice.listening && voiceTarget === "title")
                    ? "bg-rose-600 text-white animate-pulse"
                    : "bg-blue-50 text-blue-700 hover:bg-blue-100"
                }`}
              >
                {aiVoiceEnabled && aiVoice.processing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Обробка ШІ...
                  </>
                ) : (aiVoiceEnabled ? aiVoice.recording : voice.listening && voiceTarget === "title") ? (
                  <>
                    <MicOff className="w-3.5 h-3.5" />
                    Стоп
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    {aiVoiceEnabled ? "Голосом (ШІ)" : "Голосом"}
                  </>
                )}
              </button>
            </div>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Напишіть або натисніть «Голосом»..."
              required
              autoFocus={!autoStartVoice}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-base focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {voice.listening && voiceTarget === "title" && (
              <div className="mt-1.5 text-xs text-rose-600 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-600 animate-ping" />
                {voice.interimText
                  ? `«${voice.interimText}...»`
                  : "Говоріть назву задачі..."}
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-medium text-slate-700">
                Коментар / деталі
              </label>
              <button
                type="button"
                onClick={() => toggleVoiceFor("description")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                  voice.listening && voiceTarget === "description"
                    ? "bg-rose-600 text-white animate-pulse"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {voice.listening && voiceTarget === "description" ? (
                  <>
                    <MicOff className="w-3.5 h-3.5" />
                    Стоп
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    Диктувати
                  </>
                )}
              </button>
            </div>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Розміри, тираж, номер замовлення або примітка..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {voice.listening && voiceTarget === "description" && (
              <div className="mt-1 text-xs text-rose-600">
                {voice.interimText
                  ? `«${voice.interimText}...»`
                  : "Говоріть коментар..."}
              </div>
            )}
          </div>

          {(voice.error || aiVoice.error) && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
              {aiVoice.error || voice.error}
            </div>
          )}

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

          {/* Optional Deadline */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700">
                <CalendarClock className="w-4 h-4 text-slate-500" />
                Дедлайн (якщо потрібно)
              </label>
              <div className="flex items-center gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={() => setDueAtInput(makePresetDateTime(0, 17))}
                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-medium text-slate-700 transition"
                >
                  Сьогодні 17:00
                </button>
                <button
                  type="button"
                  onClick={() => setDueAtInput(makePresetDateTime(1, 12))}
                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-medium text-slate-700 transition"
                >
                  Завтра 12:00
                </button>
                {dueAtInput && (
                  <button
                    type="button"
                    onClick={() => setDueAtInput("")}
                    className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-[11px] font-medium text-rose-600 transition"
                  >
                    Прибрати
                  </button>
                )}
              </div>
            </div>
            <input
              type="datetime-local"
              value={dueAtInput}
              onChange={(e) => setDueAtInput(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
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
              {priority === "urgent"
                ? "Термінова задача"
                : "Позначити терміновою"}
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
                Обраному працівнику автоматично прийде сповіщення на пристрій про
                нову задачу.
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
              {task.due_at && (
                <div>
                  <span className="text-slate-400">Дедлайн:</span>{" "}
                  <span className="font-medium text-slate-800">
                    {formatFullDateTime(task.due_at)}
                  </span>
                </div>
              )}
              {task.created_by !== task.assigned_to && (
                <div>
                  <span className="text-slate-400">Переглянуто виконавцем:</span>{" "}
                  {task.seen_at ? (
                    <span className="text-sky-700 font-medium">
                      ✓✓ {formatFullDateTime(task.seen_at)}
                    </span>
                  ) : task.status !== "todo" ? (
                    <span className="text-sky-700 font-medium">✓✓ Взято в роботу</span>
                  ) : (
                    <span className="text-slate-400">✓ Ще не переглянуто</span>
                  )}
                </div>
              )}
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
                      (у роботі:{" "}
                      {formatDuration(task.started_at, task.completed_at)})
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
                onClick={() => {
                  voice.stop();
                  aiVoice.stop();
                  if (mode === "edit") {
                    setIsEditing(false);
                  } else {
                    onClose();
                  }
                }}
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
        )}
      </div>
    </div>
  );
}
