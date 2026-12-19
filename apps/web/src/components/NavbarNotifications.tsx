import { useEffect, useState } from "react";
import type { NotificationItem, NotificationListResponse } from "@app/shared";

export default function NavbarNotifications() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function refresh() {
      try {
        const response = await fetch("/api/notifications", {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const data: NotificationListResponse = await response.json();
        setItems(data.notifications);
        setUnread(data.unreadCount);
        setError("");
      } catch {
        if (!controller.signal.aborted) setError("Không tải được thông báo.");
      }
    }

    void refresh();
    const interval = window.setInterval(() => void refresh(), 30_000);
    return () => {
      window.clearInterval(interval);
      controller.abort();
    };
  }, []);

  async function markRead(id: number) {
    try {
      const response = await fetch(`/api/notifications/${id}/read`, {
        method: "PATCH",
      });
      if (!response.ok) throw new Error();
      setItems((current) =>
        current.map((item) =>
          item.id === id ? { ...item, readAt: new Date().toISOString() } : item,
        ),
      );
      setUnread((count) => Math.max(0, count - 1));
      setError("");
    } catch {
      setError("Không đánh dấu được thông báo đã đọc.");
    }
  }

  return (
    <details className="nav-popover">
      <summary
        className="nav-button nav-button--text nav-bell"
        aria-label={`Thông báo${unread > 0 ? ` (${unread} chưa đọc)` : ""}`}
      >
        <svg
          width="23"
          height="23"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          aria-hidden="true"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4M12 2V0" />
        </svg>
        {unread > 0 && <span className="nav-unread">{unread}</span>}
      </summary>
      <div className="nav-popover-panel nav-notification-panel">
        {error && <p role="alert">{error}</p>}
        {!error && items.length === 0 && <p>Không có thông báo nào.</p>}
        {items.length > 0 && (
          <ul>
            {items.map((item) => (
              <li key={item.id}>
                <p>{item.payload?.message || "Bạn có thông báo mới."}</p>
                <time dateTime={item.createdAt}>
                  {new Date(item.createdAt).toLocaleString("vi-VN")}
                </time>
                {!item.readAt && (
                  <button type="button" onClick={() => void markRead(item.id)}>
                    Đánh dấu đã đọc
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
