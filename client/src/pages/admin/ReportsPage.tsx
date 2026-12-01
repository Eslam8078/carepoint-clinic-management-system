import { useEffect, useState } from 'react';
import { Activity, CalendarCheck, Check, Download, Stethoscope, Users } from 'lucide-react';
import { api } from '../../api';
import { exportCsv } from '../../features/exports/exportCsv';
import StatCard from '../../components/dashboard/StatCard';

export default function ReportsPage() {
  const [report, setReport] = useState<any>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const load = () => { setLoading(true); setError(''); api<any>('/admin/reports/summary').then(setReport).catch(e=>setError(e instanceof Error ? e.message : 'Unable to load reports')).finally(()=>setLoading(false)); };
  useEffect(()=>{load();},[]);
  const statuses = report?.statusCounts ?? [];
  const maxReportStatusCount = Math.max(1, ...statuses.map((item:any) => item.count));
  return <div className="page simple-page"><div className="page-heading"><div><div className="eyebrow">CAREPOINT ANALYTICS</div><h1>Clinic reports</h1><p>Appointment outcomes and patient activity, based on live records.</p></div><div className="heading-actions"><button className="secondary-btn" disabled={!report} onClick={()=>exportCsv('carepoint-clinic-report.csv',['Metric','Value'],[['Registered patients',report?.patients],['Active doctors',report?.doctors],['Appointments this month',report?.monthAppointments],['Completed visits',report?.completedAppointments],...(report?.statusCounts??[]).map((item:any)=>[`Status: ${item._id}`,item.count])])}><Download size={15}/> Export CSV</button><button className="secondary-btn" onClick={load}><Activity size={16}/> Refresh</button></div></div>
    {error && <div className="notice"><Activity size={17}/><span>{error}</span></div>}{loading ? <div className="panel empty-panel">Loading report data…</div> : report && <><section className="stat-grid"><StatCard label="Registered patients" value={String(report.patients)} change="Live data" icon={Users} tone="tone-purple"/><StatCard label="Active doctors" value={String(report.doctors)} change="Live data" icon={Stethoscope} tone="tone-blue"/><StatCard label="Appointments this month" value={String(report.monthAppointments)} change="Calendar month" icon={CalendarCheck} tone="tone-orange"/><StatCard label="Completed visits" value={String(report.completedAppointments)} change="All time" icon={Check} tone="tone-green"/></section><section className="panel table-panel"><div className="panel-heading"><div><h2>Appointment outcomes</h2><p>Counts by current appointment status</p></div></div><div className="status-breakdown">{statuses.map((s:any)=><div className="status-breakdown-row" key={s._id}><div className="status-row-main"><span className={`status status-${String(s._id).replaceAll('_','-')}`}><i/>{String(s._id).replaceAll('_',' ')}</span><span className="status-meter"><i style={{width:`${Math.max(4, s.count / maxReportStatusCount * 100)}%`}}/></span></div><strong>{s.count}</strong></div>)}{!statuses.length&&<p className="muted">No appointment activity has been recorded yet.</p>}</div></section></>}
  </div>;
}
