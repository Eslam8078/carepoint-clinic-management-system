import { tr } from '../lib/i18n';
import { NavLink } from 'react-router-dom';
import { ExternalLink, Building2, BarChart3, CalendarClock, ChevronDown, ChevronRight, CircleHelp, ClipboardList, HeartPulse, LayoutDashboard, LogOut, MessageSquareText, Settings2, ShieldCheck, Stethoscope, UserCog, Users, CalendarDays } from 'lucide-react';
import { initials } from '../lib/identity';
import { aboutHref } from '../lib/clinic';
import type { User } from '../types';

const navGroups = [
  { label: 'CLINIC', items: [
    { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/appointments', label: 'Appointments', icon: CalendarDays },
    { to: '/patients', label: 'Patients', icon: Users },
    { to: '/clinical', label: 'Clinical records', icon: ClipboardList },
  ] },
  { label: 'TEAM & SETUP', items: [
    { to: '/doctors', label: 'Doctors & staff', icon: Stethoscope },
    { to: '/admins', label: 'Administrators', icon: UserCog },
    { to: '/schedules', label: 'Doctor schedules', icon: CalendarClock },
    { to: '/specialties', label: 'Specialties', icon: HeartPulse },
    { to: '/intake-questions', label: 'Pre-visit questions', icon: MessageSquareText },
    { to: '/clinic-profile', label: 'Clinic profile', icon: Building2 },
  ] },
  { label: 'INSIGHTS', items: [
    { to: '/reports', label: 'Reports', icon: BarChart3 },
    { to: '/audit', label: 'Audit history', icon: ShieldCheck },
  ] },
];

export default function Sidebar({ user, clinicName, onLogout, mobileOpen, closeMobile }: { user: User; clinicName: string; onLogout: () => void; mobileOpen: boolean; closeMobile: () => void }) {
  return <>
    {mobileOpen && <button className="mobile-scrim" onClick={closeMobile} aria-label={tr('Close navigation')}/>}
    <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
      <div className="brand"><div className="brand-mark"><HeartPulse size={22}/></div><span>carepoint<span className="brand-dot">.</span></span></div>
      <div className="workspace-switch"><div className="workspace-icon"><Stethoscope size={17}/></div><div><strong>{clinicName}</strong><small>{tr('Clinic workspace')}</small></div><ChevronDown size={15} className="subtle-icon"/></div>
      <div className="sidebar-nav-scroll">{navGroups.map(group => <div key={group.label} className="nav-group"><div className="nav-caption">{tr(group.label)}</div><nav className="nav-list">{group.items.map(item => <NavLink key={item.to} to={item.to} end={item.end} onClick={closeMobile} className={({isActive})=>`nav-link ${isActive?'active':''}`}><item.icon size={18}/><span>{tr(item.label)}</span></NavLink>)}</nav></div>)}</div>
      <div className="nav-caption nav-caption-bottom">{tr('PREFERENCES')}</div>
      <NavLink to="/settings" onClick={closeMobile} className={({isActive})=>`nav-link ${isActive?'active':''}`}><Settings2 size={18}/><span>{tr('Settings')}</span></NavLink>
      <a href={aboutHref()} target="_blank" rel="noreferrer" className="nav-link"><ExternalLink size={18}/><span>{tr('About the clinic')}</span></a>
      <div className="sidebar-bottom">
        <div className="help-card"><div className="help-icon"><CircleHelp size={17}/></div><div><strong>{tr('Need a hand?')}</strong><small>{tr('Visit the help centre')}</small></div><ChevronRight size={16}/></div>
        <div className="profile-row"><div className="avatar avatar-purple">{initials(user.fullName)}</div><div className="profile-copy"><strong>{user.fullName}</strong><small>{user.role}</small></div><button className="icon-btn" onClick={onLogout} title={tr('Sign out')} aria-label={tr('Sign out')}><LogOut size={17}/></button></div>
      </div>
    </aside>
  </>;
}
