"use client";

import React, { useMemo } from "react";
import { X, Users } from "lucide-react";
import {
  DEPARTMENT_MAP,
  DepartmentId,
  SafeUser,
  TaskWithUsers,
} from "@/lib/types";
import { formatTimeShort } from "@/lib/time";

interface TeamPresenceModalProps {
  department: DepartmentId;
  users: SafeUser[];
  tasks: TaskWithUsers[];
  currentUserId: string;
  onClose: () => void;
}

const ONLINE_THRESHOLD_MS = 60_000; // 1 хвилина

export function isUserOnline(lastSeenAt?: string | null): boolean {
  if (!lastSeenAt) return false;
  return Date.now() - new Date(lastSeenAt).getTime() <= ONLINE_THRESHOLD_MS;
}

function formatPresenceLabel(lastSeenAt?: string | null): {
  online: boolean;
  label: string;
} {
  if (!lastSeenAt) {
    return { online: false, label: "Ще не заходив(ла)" };
  }
  const diffMs = Date.now() - new Date(lastSeenAt).getTime();
  if (diffMs <= ONLINE_THRESHOLD_MS) {
    return { online: true, label: "У мережі · зараз на дошці" };
  }
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 60) {
    return { online: false, label: `Був(ла) ${diffMin} хв тому` };
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return { online: false, label: `Був(ла) ${diffHours} год тому` };
  }
  return { online: false, label: `Був(ла) ${formatTimeShort(lastSeenAt)}` };
}

export function TeamPresenceModal({
  department,
  users,
  tasks,
  currentUserId,
  onClose,
}: TeamPresenceModalProps) {
  const deptInfo = DEPARTMENT_MAP[department];

  const members = useMemo(() => {
    const list = users.filter(
      (u) =>
        u.is_active &&
        u.role !== "admin" &&
        (u.department === department || u.secondary_department === department)
    );

    return list
      .map((u) => {
        const presence = formatPresenceLabel(u.last_seen_at);
        const inProgressCount = tasks.filter(
          (t) => t.assigned_to === u.id && t.status === "in_progress"
        ).length;
        const todoCount = tasks.filter(
          (t) => t.assigned_to === u.id && t.status === "todo"
        ).length;
        return {
          user: u,
          presence,
          inProgressCount,
          todoCount,
          lastSeenMs: u.last_seen_at ? new Date(u.last_seen_at).getTime() : 0,
        };
      })
      .sort((a, b) => {
        if (a.presence.online !== b.presence.online) {
          return a.presence.online ? -1 : 1;
        }
        return b.lastSeenMs - a.lastSeenMs;
      });
  }, [users, tasks, department]);

  const onlineCount = members.filter((m) => m.presence.online).length;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/30 backdrop-blur-md p-0 sm:p-4">
      <div className="w-full sm:max-w-md glass-modal rounded-t-3xl sm:rounded-3xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-zinc-900 text-white flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-zinc-900">
                Відділ «{deptInfo?.name ?? department}»
              </h2>
              <p className="text-xs text-zinc-500">
                Усього: <b>{members.length}</b> · У мережі:{" "}
                <b className="text-emerald-700">{onlineCount}</b>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-700 hover:bg-white/70"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1 space-y-2">
          {members.length === 0 ? (
            <div className="p-8 text-center text-sm text-zinc-400">
              У цьому відділі поки немає працівників
            </div>
          ) : (
            members.map(({ user, presence, inProgressCount, todoCount }) => (
              <div
                key={user.id}
                className="p-3 rounded-2xl bg-white/80 border border-white flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative shrink-0">
                    <div className="w-9 h-9 rounded-full bg-zinc-900/8 text-zinc-800 font-semibold text-xs flex items-center justify-center">
                      {user.full_name
                        .split(" ")
                        .slice(0, 2)
                        .map((w) => w[0])
                        .join("")}
                    </div>
                    <span
                      className={`w-2.5 h-2.5 rounded-full absolute -bottom-0.5 -right-0.5 ring-2 ring-white ${
                        presence.online
                          ? "bg-emerald-500 animate-pulse"
                          : "bg-zinc-300"
                      }`}
                    />
                  </div>

                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-zinc-900 truncate">
                      {user.full_name}
                      {user.id === currentUserId && (
                        <span className="text-xs font-normal text-zinc-400">
                          {" "}
                          (Ви)
                        </span>
                      )}
                    </div>
                    {user.position && (
                      <div className="text-[11px] font-medium text-zinc-600 truncate">
                        {user.position}
                      </div>
                    )}
                    <div
                      className={`text-[11px] ${
                        presence.online
                          ? "text-emerald-700 font-medium"
                          : "text-zinc-400"
                      }`}
                    >
                      {presence.label}
                    </div>
                  </div>
                </div>

                <div className="text-right text-[11px] text-zinc-500 shrink-0">
                  {inProgressCount > 0 ? (
                    <span className="px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-800 font-medium">
                      У роботі: {inProgressCount}
                    </span>
                  ) : todoCount > 0 ? (
                    <span className="px-2 py-0.5 rounded-full bg-zinc-900/5 text-zinc-600">
                      Черга: {todoCount}
                    </span>
                  ) : (
                    <span className="text-zinc-400">Вільно</span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
