import { useState } from 'react';
import type { Membership } from '../../api';
import { t, type Lang } from '../../lib/i18n';

export default function ClinicPicker({ memberships, lang, onPick }: { memberships: Membership[]; lang: Lang; onPick: (m: Membership) => void }) {
  const [selected, setSelected] = useState(memberships[0]?.clinicId ?? '');
  if (!memberships.length) return <div className="login-card"><p role="alert">{t(lang, 'noClinic')}</p></div>;
  return <div className="login-card">
    <h1>{t(lang, 'chooseClinic')}</h1><p className="muted">{t(lang, 'chooseClinicHint')}</p>
    <form className="login-form" onSubmit={(e) => { e.preventDefault(); const m = memberships.find((x) => x.clinicId === selected); if (m) onPick(m); }}>
      <label>{t(lang, 'chooseClinic')}
        <select value={selected} onChange={(e) => setSelected(e.target.value)}>
          {memberships.map((m) => <option key={m.clinicId} value={m.clinicId}>{m.clinicName} ({m.role})</option>)}
        </select>
      </label>
      <button className="primary-btn full-btn">{t(lang, 'continue')}</button>
    </form>
  </div>;
}
