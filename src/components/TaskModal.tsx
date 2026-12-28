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
  Check,
  Search,
  Users,
  Pause,
  Play,
  MessageCircle,
} from "lucide-react";
import {
  DEPARTMENT_MAP,
  DEPARTMENTS,
  DepartmentId,
  SafeUser,
  TaskComment,
  TaskPriority,
  TaskStatus,
  TaskWithUsers,
  userHasDepartment,
} from "@/lib/types";
import { compressImageForScan } from "@/lib/compress-image";
import {
  formatFullDateTime,
  formatMsDuration,
  getNetWorkMs,
} from "@/lib/time";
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
  onAskAboutTask?: (task: TaskWithUsers) => void;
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
  onAskAboutTask,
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
  const [selectedAssignees, setSelectedAssignees] = useState<string[]>(
    mode === "edit" && task
      ? [task.assigned_to]
      : mode === "handoff"
        ? []
        : [currentUser.id]
  );
  const [assignmentMode, setAssignmentMode] = useState<"shared" | "chain">(
    "shared"
  );
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentBody, setCommentBody] = useState("");
  const [commentRecipientId, setCommentRecipientId] = useState<string>(
    task && task.assigned_to !== currentUser.id ? task.assigned_to : ""
  );
  const [commentSending, setCommentSending] = useState(false);

  useEffect(() => {
    if (!task || mode === "create" || mode === "handoff") return;
    let cancelled = false;
    setCommentsLoading(true);
    fetch(`/api/tasks/${task.id}/comments`)
      .then((r) => (r.ok ? r.json() : { comments: [] }))
      .then((data) => {
        if (!cancelled) setComments(data.comments ?? []);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setCommentsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [task?.id, mode]);

  async function handleSendComment() {
    if (!task || !commentBody.trim() || commentSending) return;
    setCommentSending(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body: commentBody.trim(),
          recipient_id: commentRecipientId || null,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.comment) {
          setComments((prev) => [...prev, data.comment]);
        }
        setCommentBody("");
      }
    } finally {
      setCommentSending(false);
    }
  }
  const [chainNotes, setChainNotes] = useState<Record<string, string>>({});
  const [isOrder, setIsOrder] = useState(false);
  const [orderNumber, setOrderNumber] = useState("");
  const [orderQty, setOrderQty] = useState("");
  const [scanningOrder, setScanningOrder] = useState(false);

  async function handleScanOrderPhoto(file: File | null) {
    if (!file) return;
    setScanningOrder(true);
    setError(null);
    try {
      const optimized = await compressImageForScan(file);
      const fd = new FormData();
      fd.append("image", optimized);
      const res = await fetch("/api/production/scan-order", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Помилка розпізнавання фото");
        return;
      }
      const o = data.order || {};
      if (o.order_number) setOrderNumber(String(o.order_number));
      if (o.amount) setOrderQty(String(o.amount));
      const titleParts = [
        o.order_number ? `№${o.order_number}` : "",
        o.customer || "",
        o.product || "",
      ].filter(Boolean);
      if (titleParts.length > 0) setTitle(titleParts.join(" · "));

      const lines: string[] = [];
      if (o.designer) lines.push(`Дизайнер: ${o.designer}`);
      if (o.date_start) lines.push(`Дата прийому: ${o.date_start}`);
      if (o.date_finish) lines.push(`Дата здачі: ${o.date_finish}`);
      if (Array.isArray(o.materials) && o.materials.length > 0) {
        lines.push("Матеріали:");
        o.materials.forEach((m: { name?: string; amount?: string; unit?: string }) => {
          lines.push(`• ${m.name || ""} — ${m.amount || ""} ${m.unit || ""}`.trim());
        });
      } else if (typeof o.materials === "string" && o.materials) {
        lines.push(`Матеріали / друк: ${o.materials}`);
      }
      if (Array.isArray(o.print_rows) && o.print_rows.length > 0) {
        lines.push("Друк:");
        o.print_rows.forEach((p: { equipment?: string; paper_gsm?: string; paper_size?: string; colors?: string; sheets_print?: string }) => {
          lines.push(
            `• ${[p.equipment, p.paper_gsm ? `${p.paper_gsm} г/м` : "", p.paper_size, p.colors, p.sheets_print ? `${p.sheets_print} арк.` : ""].filter(Boolean).join(" · ")}`
          );
        });
      }
      if (Array.isArray(o.operations) && o.operations.length > 0) {
        lines.push("Операції:");
        o.operations.forEach(
          (op: { name?: string; amount?: string | number }, idx: number) => {
            lines.push(
              `${idx + 1}. ${op.name || "Операція"}${op.amount ? ` — ${op.amount}` : ""}`
            );
          }
        );
      }
      if (lines.length > 0) setDescription(lines.join("\n"));
    } catch {
      setError("Помилка мережі при скануванні наряду");
    } finally {
      setScanningOrder(false);
    }
  }
  const [assigneeSearch, setAssigneeSearch] = useState("");
  const [assigneeDeptFilter, setAssigneeDeptFilter] = useState<string>("all");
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
  const [editingResumeTime, setEditingResumeTime] = useState(false);
  const [resumeTimeInput, setResumeTimeInput] = useState("");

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
        setSelectedAssignees([res.assigneeId]);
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

  const activeUsers = useMemo(
    () => users.filter((u) => u.is_active),
    [users]
  );

  const usersByDept = useMemo(() => {
    return DEPARTMENTS.map((dept) => ({
      dept,
      members: activeUsers.filter((u) => u.department === dept.id),
    })).filter((g) => g.members.length > 0);
  }, [activeUsers]);

  const filteredPickerUsers = useMemo(() => {
    const q = assigneeSearch.trim().toLowerCase();
    return activeUsers.filter((u) => {
      if (assigneeDeptFilter !== "all" && u.department !== assigneeDeptFilter) {
        return false;
      }
      if (q && !u.full_name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [activeUsers, assigneeDeptFilter, assigneeSearch]);

  const multiDeptSelected = useMemo(() => {
    if (selectedAssignees.length <= 1) return false;
    const depts = new Set<DepartmentId>();
    for (const uid of selectedAssignees) {
      const u = activeUsers.find((item) => item.id === uid);
      if (u) depts.add(u.department);
    }
    return depts.size > 1;
  }, [selectedAssignees, activeUsers]);

  function removeAssigneeAt(idx: number) {
    setSelectedAssignees((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      if (next.length === 1) {
        setAssignedTo(next[0]);
        const chosen = activeUsers.find((u) => u.id === next[0]);
        if (chosen) setDepartment(chosen.department);
      } else if (next.length > 0) {
        setAssignedTo(next[0]);
      } else {
        setAssignedTo("");
      }
      return next;
    });
    setChainNotes((prev) => {
      const next: Record<string, string> = {};
      Object.entries(prev).forEach(([k, v]) => {
        const num = Number(k);
        if (Number.isInteger(num) && String(num) === k) {
          if (num < idx) next[k] = v;
          else if (num > idx) next[String(num - 1)] = v;
        } else {
          next[k] = v;
        }
      });
      return next;
    });
  }

  function addAssigneeAgain(uid: string) {
    setSelectedAssignees((prev) => {
      const next = [...prev, uid];
      if (!assignedTo) setAssignedTo(next[0]);
      return next;
    });
  }

  function toggleAssignee(uid: string) {
    setSelectedAssignees((prev) => {
      const next = prev.includes(uid)
        ? prev.filter((id) => id !== uid)
        : [...prev, uid];
      if (next.length === 1) {
        setAssignedTo(next[0]);
        const chosen = activeUsers.find((u) => u.id === next[0]);
        if (chosen) setDepartment(chosen.department);
      } else if (next.length > 0) {
        setAssignedTo(next[0]);
      } else {
        setAssignedTo("");
      }
      return next;
    });
  }

  function selectOnlyAssignee(uid: string) {
    setSelectedAssignees([uid]);
    setAssignedTo(uid);
    const chosen = activeUsers.find((u) => u.id === uid);
    if (chosen) setDepartment(chosen.department);
  }

  function selectWholeDepartment(deptId: DepartmentId) {
    const deptMemberIds = activeUsers
      .filter((u) => u.department === deptId && u.username !== "admin")
      .map((u) => u.id);
    if (deptMemberIds.length === 0) return;
    setSelectedAssignees((prev) => {
      const allAlreadyIn = deptMemberIds.every((id) => prev.includes(id));
      const next = allAlreadyIn
        ? prev.filter((id) => !deptMemberIds.includes(id))
        : Array.from(new Set([...prev, ...deptMemberIds]));
      if (next.length === 1) {
        const chosen = activeUsers.find((u) => u.id === next[0]);
        if (chosen) setDepartment(chosen.department);
      } else if (next.length > 1) {
        setDepartment(deptId);
      }
      setAssignedTo(next[0] || "");
      return next;
    });
  }

  function handleAssigneeChange(newUserId: string) {
    setAssignedTo(newUserId);
    setSelectedAssignees(newUserId ? [newUserId] : []);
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
    const targetIds =
      mode === "edit"
        ? assignedTo
          ? [assignedTo]
          : []
        : selectedAssignees;

    if (targetIds.length === 0) {
      setError("Оберіть хоча б одного працівника, кому призначити задачу");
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
          assigned_to: targetIds[0],
          ...(mode !== "edit"
            ? {
                assigned_to_ids: targetIds,
                assignment_mode: targetIds.length > 1 ? assignmentMode : "shared",
                ...(targetIds.length > 1 && assignmentMode === "chain"
                  ? { chain_notes: chainNotes }
                  : {}),
                ...(isOrder
                  ? {
                      is_order: true,
                      order_number: orderNumber.trim() || null,
                      order_qty: orderQty.trim() || null,
                    }
                  : {}),
              }
            : {}),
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

  async function handleModalPauseAction(
    action: "pause" | "resume" | "adjust_resume",
    customIso?: string
  ) {
    if (!task) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pause_action: action,
          ...(customIso ? { resumed_at: customIso } : {}),
        }),
      });
      if (res.ok) {
        setEditingResumeTime(false);
        onSaved();
        onClose();
      } else {
        const d = await res.json();
        setError(d.error || "Не вдалося оновити паузу");
      }
    } catch {
      setError("Помилка з'єднання");
    } finally {
      setSaving(false);
    }
  }

  async function handleCompleteChainStep(stepIdx: number) {
    if (!task) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chain_complete_step: stepIdx }),
      });
      if (res.ok) {
        onSaved();
        onClose();
      } else {
        const d = await res.json();
        setError(d.error || "Не вдалося позначити етап");
      }
    } catch {
      setError("Помилка з'єднання");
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
      userHasDepartment(currentUser, task!.department) ||
      task!.created_by === currentUser.id ||
      task!.assigned_to === currentUser.id);

  const otherRecipientsCount =
    mode === "edit"
      ? assignedTo && assignedTo !== currentUser.id
        ? 1
        : 0
      : selectedAssignees.filter((id) => id !== currentUser.id).length;
  const willNotifyOther = otherRecipientsCount > 0;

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
                  {task.description
                    .split(/(https?:\/\/[^\s]+)/g)
                    .map((part, idx) =>
                      /^https?:\/\/[^\s]+$/.test(part) ? (
                        <a
                          key={idx}
                          href={part}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-600 hover:text-blue-800 underline break-all"
                        >
                          {part}
                        </a>
                      ) : (
                        <React.Fragment key={idx}>{part}</React.Fragment>
                      )
                    )}
                </p>
              ) : (
                <p className="text-xs text-slate-400 italic">
                  Коментар не додано
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-white/75 border border-slate-200/70">
                <div className="text-slate-400 mb-0.5">
                  {task.assignee_names && task.assignee_names.length > 1
                    ? "Виконавці"
                    : "Виконавець"}
                </div>
                <div className="font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                  <UserCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>
                    {task.assignee_names && task.assignee_names.length > 1
                      ? task.assignee_names.join(", ")
                      : task.assignee_name}
                  </span>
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

            {task.chain && task.chain.steps.length > 0 && (() => {
              const canManualCheck =
                currentUser.role === "admin" ||
                task.created_by === currentUser.id;
              return (
                <div className="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-200/80 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-indigo-950">
                      Ланцюжок виконання (
                      {task.chain.steps.filter((s) => s.status === "done").length}
                      /{task.chain.steps.length} готово)
                    </div>
                    {canManualCheck && (
                      <span className="text-[10px] text-indigo-700 font-medium">
                        можна позначити вручну
                      </span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {task.chain.steps.map((step, idx) => (
                      <div
                        key={`${step.user_id}-${idx}`}
                        className={`flex flex-col gap-1 text-xs px-2.5 py-1.5 rounded-lg border ${
                          step.status === "done"
                            ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                            : step.status === "active"
                              ? "bg-white border-blue-300 text-blue-950 font-semibold"
                              : "bg-white/60 border-slate-200 text-slate-500"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {canManualCheck && step.status !== "done" ? (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleCompleteChainStep(idx)}
                                title="Позначити цей етап як виконаний (запишеться в журнал активності)"
                                className="w-5 h-5 rounded-md border border-indigo-400 bg-white hover:bg-emerald-500 hover:border-emerald-500 hover:text-white flex items-center justify-center shrink-0 transition"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                            ) : (
                              <span className="shrink-0">
                                {step.status === "done"
                                  ? "✅"
                                  : step.status === "active"
                                    ? "🔵"
                                    : "⏳"}
                              </span>
                            )}
                            <span className="truncate">
                              {idx + 1}. {step.user_name}
                            </span>
                          </div>
                          <span className="text-[11px] shrink-0">
                            {step.status === "done" && step.completed_at
                              ? formatFullDateTime(step.completed_at).slice(-5)
                              : step.status === "active"
                                ? "зараз тут"
                                : "очікує"}
                          </span>
                        </div>
                        {step.note && (
                          <div className="pl-7 text-[11px] font-normal text-slate-600 whitespace-pre-wrap break-words">
                            {step.note}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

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
              {task.paused_at && (
                <div className="text-amber-800 font-semibold">
                  ⏸ Зараз на паузі з {formatFullDateTime(task.paused_at)}
                </div>
              )}
              {(task.paused_total_ms || 0) >= 60_000 && (
                <div>
                  <span className="text-slate-400">Сумарний час пауз:</span>{" "}
                  <span className="font-medium text-amber-800">
                    {formatMsDuration(task.paused_total_ms || 0)}
                  </span>
                </div>
              )}
              {task.last_paused_at && task.last_resumed_at && !task.paused_at && (
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span>
                    <span className="text-slate-400">Продовжено після паузи:</span>{" "}
                    <span className="font-medium text-slate-800">
                      {formatFullDateTime(task.last_resumed_at)}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setResumeTimeInput(
                        toLocalDateTimeInput(task.last_resumed_at)
                      );
                      setEditingResumeTime((v) => !v);
                    }}
                    className="text-xs font-semibold text-blue-700 hover:text-blue-900 underline underline-offset-2"
                  >
                    Змінити час продовження
                  </button>
                </div>
              )}
              {task.completed_at && (
                <div>
                  <span className="text-slate-400">Завершено:</span>{" "}
                  {formatFullDateTime(task.completed_at)}{" "}
                  {task.started_at && (
                    <span className="text-emerald-700 font-medium">
                      (чистий час роботи: {formatMsDuration(getNetWorkMs(task))})
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Pause / Resume / Adjust Resume Time controls in Read-Only Details */}
            {task.status === "in_progress" && (
              <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5">
                {!task.paused_at ? (
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs text-slate-600">
                      Потрібно тимчасово перерватися?
                    </span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleModalPauseAction("pause")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-950 text-xs font-semibold transition"
                    >
                      <Pause className="w-3.5 h-3.5 fill-current" />
                      Поставити на паузу
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-amber-900">
                      Задача на паузі з {formatFullDateTime(task.paused_at)}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleModalPauseAction("resume")}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Продовжити зараз
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResumeTimeInput(
                            toLocalDateTimeInput(new Date().toISOString())
                          );
                          setEditingResumeTime((v) => !v);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium transition"
                      >
                        <Clock className="w-3.5 h-3.5 text-sky-600" />
                        Забули натиснути? Вказати час
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {editingResumeTime && (
              <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 space-y-2">
                <div className="text-xs font-semibold text-sky-950">
                  Оберіть час, коли ви фактично продовжили виконання задачі:
                </div>
                <input
                  type="datetime-local"
                  value={resumeTimeInput}
                  onChange={(e) => setResumeTimeInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-sky-300 text-sm"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingResumeTime(false)}
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-medium"
                  >
                    Скасувати
                  </button>
                  <button
                    type="button"
                    disabled={saving || !resumeTimeInput}
                    onClick={() =>
                      handleModalPauseAction(
                        task.paused_at ? "resume" : "adjust_resume",
                        new Date(resumeTimeInput).toISOString()
                      )
                    }
                    className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
                  >
                    Зберегти час продовження
                  </button>
                </div>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
                {error}
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Повідомлення по задачі
                </span>
                {comments.length > 0 && (
                  <span className="text-xs text-slate-400">{comments.length}</span>
                )}
              </div>

              {commentsLoading ? (
                <div className="text-xs text-slate-400 py-1">Завантаження...</div>
              ) : comments.length === 0 ? (
                <div className="text-xs text-slate-400 py-1">
                  Поки немає повідомлень. Напишіть перше нижче.
                </div>
              ) : (
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {comments.map((c) => {
                    const isMine = c.author_id === currentUser.id;
                    return (
                      <div
                        key={c.id}
                        className={`flex ${isMine ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-2xl px-3.5 py-2 shadow-xs ${
                            isMine
                              ? "bg-blue-600 text-white rounded-br-sm"
                              : "bg-white border border-slate-200/80 text-slate-800 rounded-bl-sm"
                          }`}
                        >
                          {!isMine && (
                            <div className="text-[11px] font-semibold text-blue-600 mb-0.5">
                              {c.author_name}
                            </div>
                          )}
                          <p className="whitespace-pre-wrap break-words text-[13px] leading-snug">
                            {c.recipient_name && (
                              <span
                                className={`font-medium mr-1 ${
                                  isMine ? "text-blue-100" : "text-blue-600"
                                }`}
                              >
                                @{c.recipient_name}
                              </span>
                            )}
                            {c.body}
                          </p>
                          <div
                            className={`text-[10px] mt-1 text-right ${
                              isMine ? "text-blue-100/90" : "text-slate-400"
                            }`}
                          >
                            {formatFullDateTime(c.created_at)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="space-y-2 pt-1 border-t border-slate-200/70">
                <div className="flex items-center gap-2">
                  <label className="text-xs text-slate-500 shrink-0">
                    Сповістити:
                  </label>
                  <select
                    value={commentRecipientId}
                    onChange={(e) => setCommentRecipientId(e.target.value)}
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">Без сповіщення</option>
                    {users
                      .filter((u) => u.id !== currentUser.id)
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.full_name}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendComment();
                      }
                    }}
                    placeholder="Написати повідомлення..."
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    disabled={commentSending || !commentBody.trim()}
                    onClick={() => void handleSendComment()}
                    className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition shrink-0"
                  >
                    {commentSending ? "..." : "Надіслати"}
                  </button>
                </div>
              </div>
            </div>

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

              <div className="flex items-center gap-2 flex-wrap justify-end">
                {onAskAboutTask &&
                  (currentUser.role !== "admin" ||
                    task.assigned_to !== currentUser.id) && (
                    <button
                      type="button"
                      onClick={() => onAskAboutTask(task)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition"
                    >
                      <MessageCircle className="w-4 h-4" />
                      {currentUser.role === "admin"
                        ? "Написати виконавцю"
                        : "Уточнити в адміна"}
                    </button>
                  )}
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

          {currentUser.username === "it_dev" && mode !== "edit" && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-indigo-900">
                  Тип задачі (прев&apos;ю ІТ розробника)
                </span>
                <div className="inline-flex rounded-lg bg-white border border-indigo-200 p-0.5">
                  <button
                    type="button"
                    onClick={() => setIsOrder(false)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition ${
                      !isOrder ? "bg-zinc-900 text-white" : "text-zinc-600"
                    }`}
                  >
                    Звичайна
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsOrder(true);
                      setAssignmentMode("chain");
                      setAssigneeDeptFilter("technologist");
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition ${
                      isOrder ? "bg-indigo-600 text-white" : "text-zinc-600"
                    }`}
                  >
                    Замовлення
                  </button>
                </div>
              </div>
              {isOrder && (
                <div className="space-y-2">
                  <label className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer transition">
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      disabled={scanningOrder}
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        e.target.value = "";
                        handleScanOrderPhoto(f);
                      }}
                    />
                    {scanningOrder ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Розпізнаю наряд...
                      </>
                    ) : (
                      <>📷 Сфотографувати / завантажити наряд</>
                    )}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={orderNumber}
                      onChange={(e) => setOrderNumber(e.target.value)}
                      placeholder="Номер наряду (напр. 24-105)"
                      className="px-3 py-1.5 rounded-lg bg-white border border-indigo-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <input
                      type="text"
                      value={orderQty}
                      onChange={(e) => setOrderQty(e.target.value)}
                      placeholder="Тираж (напр. 1000 шт)"
                      className="px-3 py-1.5 rounded-lg bg-white border border-indigo-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {(voice.error || aiVoice.error) && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
              {aiVoice.error || voice.error}
            </div>
          )}

          {mode === "edit" ? (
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
                  onChange={(e) =>
                    setDepartment(e.target.value as DepartmentId)
                  }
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
          ) : (
            <div className="space-y-3">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                    <Users className="w-4 h-4 text-blue-600" />
                    Кому призначити (можна кільком) *
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => selectOnlyAssignee(currentUser.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                        selectedAssignees.length === 1 &&
                        selectedAssignees[0] === currentUser.id
                          ? "bg-zinc-900 text-white"
                          : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      Тільки собі
                    </button>
                    {selectedAssignees.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedAssignees([]);
                          setAssignedTo("");
                        }}
                        className="px-2 py-1 rounded-lg bg-white border border-slate-300 text-xs text-slate-600 hover:text-rose-600"
                      >
                        Очистити ({selectedAssignees.length})
                      </button>
                    )}
                  </div>
                </div>

                {/* Selected chips */}
                {selectedAssignees.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedAssignees.map((uid, idx) => {
                      const u = activeUsers.find((item) => item.id === uid);
                      if (!u) return null;
                      return (
                        <button
                          key={`${uid}-${idx}`}
                          type="button"
                          onClick={() => removeAssigneeAt(idx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 transition"
                        >
                          {assignmentMode === "chain" &&
                            selectedAssignees.length > 1 && (
                              <span className="font-bold">{idx + 1}.</span>
                            )}
                          <span>
                            {u.full_name}
                            {u.id === currentUser.id ? " (Ви)" : ""}
                          </span>
                          <X className="w-3 h-3" />
                        </button>
                      );
                    })}
                  </div>
                )}

                {selectedAssignees.length > 1 && (
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setAssignmentMode("shared")}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                        assignmentMode === "shared"
                          ? "bg-zinc-900 text-white"
                          : "text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      Разом (спільна)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAssignmentMode("chain")}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                        assignmentMode === "chain"
                          ? "bg-indigo-600 text-white"
                          : "text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      По черзі (1→2→3)
                    </button>
                  </div>
                )}

                {assignmentMode === "chain" && selectedAssignees.length > 1 && (
                  <div className="space-y-2">
                    <div className="text-[11px] text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-xl px-2.5 py-1.5">
                      Задача піде по черзі: щойно <b>1-й</b> натисне «Готово», вона
                      автоматично перейде до <b>2-го</b> (+ Push), і так далі.
                    </div>
                    <div className="space-y-1.5">
                      {selectedAssignees.map((uid, idx) => {
                        const u = activeUsers.find((item) => item.id === uid);
                        if (!u) return null;
                        return (
                          <div
                            key={`note-${uid}-${idx}`}
                            className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5"
                          >
                            <span className="text-[11px] font-bold text-indigo-700 shrink-0">
                              {idx + 1}.
                            </span>
                            <input
                              type="text"
                              value={chainNotes[String(idx)] ?? ""}
                              onChange={(e) =>
                                setChainNotes((prev) => ({
                                  ...prev,
                                  [String(idx)]: e.target.value,
                                }))
                              }
                              placeholder={`Коментар для ${u.full_name.split(" ")[0]} (етап ${idx + 1}, необов'язково)...`}
                              className="flex-1 bg-transparent text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none min-w-0"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Quick search & department filter chips */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={assigneeSearch}
                    onChange={(e) => setAssigneeSearch(e.target.value)}
                    placeholder="Пошук працівника за прізвищем або ім'ям..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Department dropdown filter (replaces horizontal scroll pills) */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-600">
                    Відділ
                  </label>
                  <select
                    value={assigneeDeptFilter}
                    onChange={(e) => setAssigneeDeptFilter(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="all">Усі відділи</option>
                    {DEPARTMENTS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                {assigneeDeptFilter !== "all" && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        selectWholeDepartment(assigneeDeptFilter as DepartmentId)
                      }
                      className="px-2.5 py-1 rounded-lg bg-indigo-100 hover:bg-indigo-200 text-indigo-900 text-[11px] font-semibold transition"
                    >
                      + Обрати весь відділ «
                      {DEPARTMENT_MAP[assigneeDeptFilter as DepartmentId]?.name}»
                    </button>
                  </div>
                )}

                {/* Employee tap list */}
                <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 rounded-xl bg-white border border-slate-200">
                  {filteredPickerUsers.length === 0 ? (
                    <div className="p-3 text-center text-xs text-slate-400">
                      Нікого не знайдено
                    </div>
                  ) : (
                    filteredPickerUsers.map((u) => {
                      const repeatCount = selectedAssignees.filter(
                        (id) => id === u.id
                      ).length;
                      const checked = repeatCount > 0;
                      const dept = DEPARTMENT_MAP[u.department];
                      return (
                        <div
                          key={u.id}
                          className={`w-full px-3 py-2.5 flex items-center justify-between gap-2 transition ${
                            checked ? "bg-blue-50" : "hover:bg-slate-50"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              assignmentMode === "chain" && checked
                                ? addAssigneeAgain(u.id)
                                : toggleAssignee(u.id)
                            }
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                          >
                            <span
                              className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                                checked
                                  ? "bg-blue-600 border-blue-600 text-white"
                                  : "bg-white border-slate-300"
                              }`}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </span>
                            <span
                              className={`text-xs sm:text-sm truncate ${
                                checked
                                  ? "font-semibold text-blue-950"
                                  : "text-slate-800"
                              }`}
                            >
                              {u.full_name}
                              {u.id === currentUser.id ? " (Ви)" : ""}
                            </span>
                            {assignmentMode === "chain" && repeatCount > 1 && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-indigo-600 text-white shrink-0">
                                ×{repeatCount}
                              </span>
                            )}
                          </button>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {assignmentMode === "chain" && checked && (
                              <button
                                type="button"
                                onClick={() => addAssigneeAgain(u.id)}
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-indigo-100 hover:bg-indigo-200 text-indigo-800 transition"
                                title="Додати цього працівника ще раз на наступний етап"
                              >
                                + ще раз
                              </button>
                            )}
                            {dept && (
                              <span
                                className={`shrink-0 text-[10px] font-medium px-2 py-0.5 rounded-full ${dept.badgeBg} ${dept.badgeText}`}
                              >
                                {dept.shortName}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {multiDeptSelected && (
                <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900">
                  Обрано працівників із різних відділів — задача автоматично
                  з&apos;явиться на дошці відділу кожного з них.
                </div>
              )}
            </div>
          )}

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
                {otherRecipientsCount > 1
                  ? `Обраним працівникам (${otherRecipientsCount} ос.) автоматично прийде сповіщення на пристрій про нову задачу.`
                  : "Обраному працівнику автоматично прийде сповіщення на пристрій про нову задачу."}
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
                      (чистий час роботи: {formatMsDuration(getNetWorkMs(task))})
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
                    : selectedAssignees.length > 1
                      ? `Створити (${selectedAssignees.length} ос.)`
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
