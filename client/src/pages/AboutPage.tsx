import { useEffect, useState } from 'react';
import { ArrowLeft, Building2, CalendarClock, HeartPulse, Mail, MapPin, Phone, ShieldCheck } from 'lucide-react';
import { api } from '../api';
import { t, tr, type Lang } from '../lib/i18n';

type Branch = { name: string; address?: string; phone?: string };
type About = {
  name: string; slug: string; phone?: string; email?: string; address?: string;
  aboutText?: string; aboutTextAr?: string; isSample: boolean; branches: Branch[];
};

/** Placeholder copy shown until a clinic admin writes the real About text, and always labelled as sample. */
const SAMPLE_EN = 'Carepoint Clinic is a sample clinic page. Write the real story of your clinic here: when it opened, the care it is known for, and what a first visit looks like.';
const SAMPLE_AR = 'عيادة كيربوينت دي صفحة تجريبية. اكتب هنا الحكاية الحقيقية لعيادتك: بدأت إمتى، وإيه اللي بتتميز بيه في الرعاية، وإيه اللي بيحصل في أول زيارة.';

/** The hero shows one line; the full text belongs to the "Our clinic" section below it. */
function firstSentence(text: string) {
  const line = text.split('\n')[0];
  const match = /^(.{20,160}?[.!?])\s/.exec(line);
  return match ? match[1] : line;
}

export default function AboutPage({ lang, onToggleLang }: { lang: Lang; onToggleLang: () => void }) {
  const [data, setData] = useState<About | null>(null);
  const [error, setError] = useState('');
  const slug = (() => { try { return new URLSearchParams(window.location.search).get('clinic'); } catch { return null; } })();

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        let target = slug;
        if (!target) {
          const list = await api<{ slug: string }[]>('/clinics/public');
          target = list[0]?.slug ?? null;
        }
        if (!target) throw new Error(tr('This clinic page is not published yet.'));
        const about = await api<About>(`/clinics/${encodeURIComponent(target)}/about`);
        if (alive) setData(about);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : tr('Unable to load this clinic page.'));
      }
    })();
    return () => { alive = false; };
  }, [slug]);

  // The public page follows its own language prop: Arabic copy when the reader picked Arabic and the clinic wrote it.
  const pick = (en?: string, ar?: string) => (lang === 'ar' && ar ? ar : (en ?? ''));
  const story = data ? (pick(data.aboutText, data.aboutTextAr) || pick(SAMPLE_EN, SAMPLE_AR)) : '';
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  return <div className="about-page" dir={dir}>
    <header className="about-topbar">
      <div className="brand"><span className="brand-mark"><HeartPulse size={22} /></span>carepoint<span className="brand-dot">.</span></div>
      <div className="about-topbar-actions">
        <button type="button" className="secondary-btn" onClick={onToggleLang}><ShieldCheck size={15} /> {t(lang, 'language')}</button>
        <a className="secondary-btn" href="/"><ArrowLeft size={15} /> {tr('Sign in')}</a>
      </div>
    </header>

    {error && <div className="about-error">{error}</div>}

    {!data && !error && <div className="about-loading">{tr('Loading the clinic page…')}</div>}

    {data && <>
      <section className="about-hero">
        <div className="eyebrow">{tr('ABOUT THE CLINIC')}</div>
        <h1>{data.name}</h1>
        <p>{firstSentence(story)}</p>
        {data.isSample && <div className="about-sample"><span>{tr('Sample content')}</span> {tr('This text is placeholder copy. A clinic administrator replaces it from Clinic profile.')}</div>}
      </section>

      <section className="about-body">
        <article className="panel about-story">
          <h2>{tr('Our clinic')}</h2>
          <p>{story}</p>
        </article>

        <aside className="about-side">
          <article className="panel">
            <h2>{tr('Contact')}</h2>
            <div className="about-contact">
              {data.phone && <div className="about-contact-row"><Phone size={16} /><a href={`tel:${data.phone.replace(/\s+/g, '')}`} dir="ltr">{data.phone}</a></div>}
              {data.email && <div className="about-contact-row"><Mail size={16} /><a href={`mailto:${data.email}`} dir="ltr">{data.email}</a></div>}
              {data.address && <div className="about-contact-row"><MapPin size={16} /><span>{data.address}</span></div>}
              {!data.phone && !data.email && !data.address && <p className="about-muted">{tr('Contact details will appear here once the clinic adds them.')}</p>}
            </div>
          </article>
          <article className="panel">
            <h2>{tr('Opening hours')}</h2>
            <p className="about-muted"><CalendarClock size={15} /> {tr('Ask the clinic for the current opening hours when you book; the booking page only offers times that are actually free.')}</p>
          </article>
        </aside>
      </section>

      <section className="about-branches">
        <h2><Building2 size={17} /> {tr('Branches')}</h2>
        {data.branches.length
          ? <div className="about-branch-grid">{data.branches.map((b) => <article className="panel about-branch" key={b.name}>
              <strong>{b.name}</strong>
              {b.address && <span><MapPin size={14} /> {b.address}</span>}
              {b.phone && <span><Phone size={14} /> <a href={`tel:${b.phone.replace(/\s+/g, '')}`} dir="ltr">{b.phone}</a></span>}
            </article>)}</div>
          : <p className="about-muted">{tr('No branches are published yet.')}</p>}
      </section>
    </>}

    <footer className="about-footer">
      <span>© {new Date().getFullYear()} {data?.name ?? 'Carepoint'}</span>
      <a href="/">{tr('Sign in to book a visit')}</a>
    </footer>
  </div>;
}
