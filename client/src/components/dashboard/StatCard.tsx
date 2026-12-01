import { tr } from '../../lib/i18n';
import { ArrowUpRight } from 'lucide-react';

export default function StatCard({ label, value, change, icon: Icon, tone }: { label: string; value: string; change: string; icon: any; tone: string }) {
  return <article className="stat-card">
    <div className="stat-top"><span>{label}</span><div className={`stat-icon ${tone}`}><Icon size={19}/></div></div>
    <div className="stat-value">{value}</div>
    <div className="stat-bottom"><span className="stat-change"><ArrowUpRight size={14}/>{change}</span><span>{tr('Current total')}</span></div>
  </article>;
}
