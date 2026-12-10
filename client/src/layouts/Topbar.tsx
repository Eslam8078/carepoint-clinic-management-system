import LanguageSwitch from '../components/LanguageSwitch';
import { tr, fmtDateTime } from '../lib/i18n';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Bell, CheckCircle2, ChevronDown, ChevronRight, Command, Menu, Search } from 'lucide-react';
import { api } from '../api';
import { initials } from '../lib/identity';
import type { NotificationItem, User } from '../types';

const quickLinks = [
  { label: 'Overview dashboard', to: '/', keywords: 'home metrics overview dashboard' },
  { label: 'Appointments', to: '/appointments', keywords: 'booking visits appointment calendar' },
  { label: 'Doctors & staff', to: '/doctors', keywords: 'practitioners doctors staff' },
  { label: 'Doctor schedules', to: '/schedules', keywords: 'availability shifts working hours slots' },
  { label: 'Patients', to: '/patients', keywords: 'patient records people accounts' },
  { label: 'Specialties', to: '/specialties', keywords: 'medical specialties departments' },
  { label: 'Clinic reports', to: '/reports', keywords: 'analytics reports export data' },
  { label: 'Settings', to: '/settings', keywords: 'preferences appearance theme' },
];

export default function Topbar({ user, onMenu, onLogout }: { user: User; onMenu: () => void; onLogout: () => void }) {
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationError, setNotificationError] = useState('');
  const navigate = useNavigate();
  const filteredLinks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return quickLinks.filter(item => !q || `${tr(item.label)} ${item.label} ${item.keywords}`.toLowerCase().includes(q)).slice(0, 6);
  }, [query]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault(); setSearchOpen(true);
        window.setTimeout(() => document.getElementById('global-clinic-search')?.focus(), 0);
      }
      if (event.key === 'Escape') { setSearchOpen(false); setNotificationsOpen(false); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  async function loadNotifications() {
    setNotificationError('');
    try {
      const result = await api<{ notifications: NotificationItem[]; unreadCount: number }>('/notifications?limit=20');
      setNotifications(result.notifications); setUnreadCount(result.unreadCount);
    } catch (e) { setNotificationError(e instanceof Error ? e.message : 'Notifications are unavailable'); }
  }
  function goTo(path: string) { navigate(path); setQuery(''); setSearchOpen(false); setNotificationsOpen(false); }
  async function markRead(item: NotificationItem) {
    if (item.readAt) return;
    try {
      await api(`/notifications/${item._id}/read`, { method: 'PATCH', body: JSON.stringify({}) });
      setNotifications(items => items.map(n => n._id === item._id ? { ...n, readAt: new Date().toISOString() } : n));
      setUnreadCount(count => Math.max(0, count - 1));
    } catch (e) { setNotificationError(e instanceof Error ? e.message : 'Could not mark notification as read'); }
  }
  async function markAllRead() {
    try {
      await api('/notifications/read-all', { method: 'PATCH', body: JSON.stringify({}) });
      setNotifications(items => items.map(n => ({ ...n, readAt: n.readAt || new Date().toISOString() })));
      setUnreadCount(0);
    } catch (e) { setNotificationError(e instanceof Error ? e.message : 'Could not mark notifications as read'); }
  }
  useEffect(() => { void loadNotifications(); }, []);
  return <header className="topbar">
    <button className="icon-btn mobile-menu" onClick={onMenu} aria-label={tr('Open menu')}><Menu size={21}/></button>
    <div className="breadcrumbs"><span>{tr('Workspace')}</span><ChevronRight size={14}/><strong>{tr('Carepoint')}</strong></div>
    <div className="topbar-actions">
      <div className="header-popover-anchor search-anchor">
        <label className={`search-box ${searchOpen ? 'search-box-active' : ''}`}><Search size={17}/><input id="global-clinic-search" placeholder={tr('Search workspace...')} value={query} onFocus={()=>setSearchOpen(true)} onChange={e=>{setQuery(e.target.value);setSearchOpen(true);}}/><kbd><Command size={10}/> {tr('K')}</kbd></label>
        {searchOpen && <div className="command-menu"><div className="command-menu-title">{tr('QUICK NAVIGATION')}</div>{filteredLinks.map(item=><button type="button" key={item.to} className="command-result" onClick={()=>goTo(item.to)}><span className="command-result-icon"><ArrowUpRight size={14}/></span><span>{tr(item.label)}<small>{tr(item.to === '/' ? 'Dashboard' : item.to.slice(1).replaceAll('-', ' '))}</small></span><ChevronRight size={15}/></button>)}{!filteredLinks.length&&<div className="command-empty">{tr('No matching pages. Try “appointments” or “reports”.')}</div>}<div className="command-hint"><kbd>{tr('ESC')}</kbd> {tr('to close')} <span>·</span> <kbd>{tr('Ctrl K')}</kbd> {tr('to reopen')}</div></div>}
      </div>
      <div className="header-popover-anchor">
        <button className={`icon-btn notification-btn ${notificationsOpen?'notification-active':''}`} aria-label={tr('Notifications')} onClick={()=>{const open=!notificationsOpen;setNotificationsOpen(open);setSearchOpen(false);if(open)void loadNotifications();}}><Bell size={19}/>{unreadCount>0&&<i/>}</button>
        {notificationsOpen&&<div className="notification-menu"><div className="notification-heading"><div><strong>{tr('Notifications')}</strong><small>{unreadCount ? `${unreadCount} unread` : 'You’re all caught up'}</small></div><button type="button" className="text-link" disabled={!unreadCount} onClick={()=>void markAllRead()}>{tr('Mark all read')}</button></div>
          {notificationError&&<div className="notification-error">{notificationError}</div>}
          <div className="notification-list">{notifications.map(item=><button type="button" className={`notification-item ${item.readAt?'is-read':'is-unread'}`} key={item._id} onClick={()=>void markRead(item)}><span className="notification-bullet"><Bell size={14}/></span><span className="notification-copy"><strong dir="auto">{item.title}</strong><span dir="auto">{item.message}</span><small>{fmtDateTime(item.createdAt)}</small></span>{!item.readAt&&<i className="unread-dot"/>}</button>)}{!notifications.length&&!notificationError&&<div className="notification-empty"><span className="notification-empty-icon"><CheckCircle2 size={22}/></span><strong>{tr('No notifications yet')}</strong><small>{tr('Booking updates will appear here.')}</small></div>}</div>
          <button type="button" className="notification-footer" onClick={()=>goTo('/appointments')}>{tr('Open appointments')} <ChevronRight size={14}/></button>
        </div>}
      </div>
      <LanguageSwitch/><span className="topbar-divider"/>
      <button className="top-user" onClick={onLogout}><span className="avatar avatar-purple">{initials(user.fullName)}</span><ChevronDown size={15}/></button>
    </div>
    {(searchOpen||notificationsOpen)&&<button className="popover-dismiss" aria-label={tr('Close popover')} onClick={()=>{setSearchOpen(false);setNotificationsOpen(false);}}/>}
  </header>;
}
