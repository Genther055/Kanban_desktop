"use client";

import React from "react";
import { X, Bell, CheckCheck } from "lucide-react";
import { NotificationRecord } from "@/lib/types";
import { formatTimeShort } from "@/lib/time";

interface NotificationsDrawerProps {
  notifications: NotificationRecord[];
  onClose: () => void;
  onMarkAllRead: () => void;
  onSelectNotification: (n: NotificationRecord) => void;
}

export function NotificationsDrawer({
  notifications,
  onClose,
  onMarkAllRead,
  onSelectNotification,
}: NotificationsDrawerProps) {
  const unread = notifications.filter((n) => !n.is_read).length;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[2px]">
      <div className="w-full max-w-sm bg-white h-full shadow-2xl flex flex-col">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-blue-600" />
            <h2 className="font-bold text-slate-900">
              Сповіщення {unread > 0 ? `(${unread})` : ""}
            </h2>
          </div>
          <div className="flex items-center gap-1">
            {unread > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:bg-blue-50 px-2.5 py-1.5 rounded-lg"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Прочитати всі
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {notifications.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              Поки що немає сповіщень
            </div>
          ) : (
            notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => onSelectNotification(n)}
                className={`w-full text-left p-4 hover:bg-slate-50 transition ${
                  n.is_read ? "bg-white" : "bg-blue-50/50"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-sm text-slate-900">
                    {n.title}
                  </div>
                  {!n.is_read && (
                    <span className="w-2 h-2 rounded-full bg-blue-600 mt-1.5 shrink-0" />
                  )}
                </div>
                <p className="text-xs text-slate-600 mt-1">{n.body}</p>
                <div className="text-[11px] text-slate-400 mt-1.5">
                  {formatTimeShort(n.created_at)}
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
