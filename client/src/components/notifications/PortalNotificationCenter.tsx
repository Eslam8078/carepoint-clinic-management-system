import { tr, fmtDateTime } from '../../lib/i18n';
import { useEffect, useState } from 'react';
import { Bell, CheckCircle2 } from 'lucide-react';
import { api } from '../../api';
import type { NotificationItem } from '../../types';

export default function PortalNotificationCenter() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState('');
  async function refresh() {
    setError('');
    try { const data = await api<{ notifications: NotificationItem[]; unreadCount: number }>('/notifications?limit=10'); setItems(data.notifications); setUnread(data.unreadCount); }
    catch (e) { setError(e instanceof Error ? e.message : tr('Notifications are unavailable')); }
  }
  async function markRead(item: NotificationItem) {
    if (item.readAt) return;
    try { await api(`/notifications/${item._id}/read`, { method: 'PATCH', body: JSON.stringify({}) }); setItems(list => list.map(n => n._id === item._id ? { ...n, readAt: new Date().toISOString() } : n)); setUnread(count => Math.max(0, count - 1)); }
    catch (e) { setError(e instanceof Error ? e.message : tr('Could not mark as read')); }
  }
  async function markAll() {
    try { await api('/notifications/read-all', { method: 'PATCH', body: JSON.stringify({}) }); setItems(list => list.map(n => ({ ...n, readAt: n.readAt || new Date().toISOString() }))); setUnread(0); }
    catch (e) { setError(e instanceof Error ? e.message : tr('Could not mark as read')); }
  }
  useEffect(() => { void refresh(); }, []);
  return <div className="portal-notifications"><button className="secondary-btn portal-notification-trigger" onClick={()=>{const next=!open;setOpen(next);if(next){void refresh();if(unread>0)void markAll();}}}><Bell size={15}/> {tr('Notifications')} {unread>0&&<span className="notification-count">{unread>99?'99+':unread}</span>}</button>{open&&<div className="portal-notification-menu"><div className="notification-heading"><div><strong>{tr('Notifications')}</strong><small>{unread ? `${unread} unread` : tr('All caught up')}</small></div><button type="button" className="text-link" disabled={!unread} onClick={()=>void markAll()}>{tr('Mark all read')}</button></div>{error&&<div className="notification-error">{error}</div>}{items.map(item=><button type="button" key={item._id} className={`notification-item ${item.readAt?'is-read':'is-unread'}`} onClick={()=>void markRead(item)}><span className="notification-bullet"><Bell size={14}/></span><span className="notification-copy"><strong>{item.title}</strong><span>{item.message}</span><small>{fmtDateTime(item.createdAt)}</small></span>{!item.readAt&&<i className="unread-dot"/>}</button>)}{!items.length&&!error&&<div className="notification-empty"><CheckCircle2 size={20}/><strong>{tr('No notifications yet')}</strong></div>}</div>}</div>;
}
