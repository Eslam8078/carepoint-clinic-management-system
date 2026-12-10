import { useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import IntakeQuestionsPage from '../pages/admin/IntakeQuestionsPage';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import OverviewPage from '../pages/admin/OverviewPage';
import AppointmentsPage from '../pages/admin/AppointmentsPage';
import DoctorsPage from '../pages/admin/DoctorsPage';
import PatientsPage from '../pages/admin/PatientsPage';
import SchedulesPage from '../pages/admin/SchedulesPage';
import SpecialtiesPage from '../pages/admin/SpecialtiesPage';
import ReportsPage from '../pages/admin/ReportsPage';
import SettingsPage from '../pages/SettingsPage';
import StaffAdminsPage from '../pages/admin/StaffAdminsPage';
import ProfileSecurityPanel from '../components/portal/ProfileSecurityPanel';
import ClinicalPage from '../pages/admin/ClinicalPage';
import AuditPage from '../pages/admin/AuditPage';
import ClinicProfilePage from '../pages/admin/ClinicProfilePage';
import type { User } from '../types';

export default function AdminLayout({ user, clinicName, onLogout, onUserUpdate }: { user: User; clinicName: string; onLogout: () => void; onUserUpdate: (user: User) => void }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  return <div className="app-shell"><Sidebar user={user} clinicName={clinicName} onLogout={onLogout} mobileOpen={mobileOpen} closeMobile={()=>setMobileOpen(false)}/><main className="main-area"><Topbar user={user} onMenu={()=>setMobileOpen(true)} onLogout={onLogout}/><Routes>
    <Route path="/" element={<OverviewPage user={user}/>}/>
    <Route path="/appointments" element={<AppointmentsPage/>}/>
    <Route path="/doctors" element={<DoctorsPage/>}/>
    <Route path="/schedules" element={<SchedulesPage/>}/>
    <Route path="/patients" element={<PatientsPage/>}/>
    <Route path="/specialties" element={<SpecialtiesPage/>}/>
    <Route path="/intake-questions" element={<IntakeQuestionsPage/>}/>
    <Route path="/reports" element={<ReportsPage/>}/>
    <Route path="/clinical" element={<ClinicalPage/>}/>
    <Route path="/audit" element={<AuditPage/>}/>
    <Route path="/admins" element={<StaffAdminsPage/>}/>
    <Route path="/clinic-profile" element={<ClinicProfilePage/>}/>
    <Route path="/settings" element={<><ProfileSecurityPanel user={user} onLogout={onLogout} onProfileUpdated={onUserUpdate}/><SettingsPage/></>}/>
  </Routes></main></div>;
}
