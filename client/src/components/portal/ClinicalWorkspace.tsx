import { useEffect, useState, type FormEvent } from 'react';
import { FileText, Pill, FlaskConical, Receipt, Plus, RefreshCw, Star } from 'lucide-react';
import { api } from '../../api';
import type { PortalAppointment } from '../../types';

type RecordItem = { _id: string; diagnosis: string; symptoms?: string; notes?: string; createdAt: string };
type PrescriptionItem = { _id: string; items: Array<{ medication: string; dosage: string; frequency: string; duration: string }>; createdAt: string };
type LabItem = { _id: string; tests: Array<{ name: string }>; status: string; resultSummary?: string; createdAt: string };
type InvoicePayment = { amount: number; method: 'cash' | 'card' | 'bank_transfer'; reference?: string; paidAt: string };
type InvoiceItem = { _id: string; invoiceNumber: string; total: number; paidAmount: number; status: string; createdAt: string; payments?: InvoicePayment[] };
type ReviewItem = { _id: string; appointmentId: string; rating: number; comment?: string; status: string; createdAt: string; patientId?: { fullName?: string } };

export default function ClinicalWorkspace({ role, appointments }: { role: 'doctor' | 'patient'; appointments: PortalAppointment[] }) {
  const [records, setRecords] = useState<RecordItem[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionItem[]>([]);
  const [labs, setLabs] = useState<LabItem[]>([]);
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [reviewAppointment, setReviewAppointment] = useState('');
  const [reviewRating, setReviewRating] = useState('5');
  const [reviewComment, setReviewComment] = useState('');
  const [appointmentId, setAppointmentId] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [notes, setNotes] = useState('');
  const [medication, setMedication] = useState('');
  const [dosage, setDosage] = useState('');
  const [frequency, setFrequency] = useState('');
  const [duration, setDuration] = useState('');
  const [recordId, setRecordId] = useState('');
  const [labName, setLabName] = useState('');
  const [labToUpdateId, setLabToUpdateId] = useState('');
  const [labNextStatus, setLabNextStatus] = useState('');
  const [labResultSummary, setLabResultSummary] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function refresh() {
    try {
      const [r, p, l, i, v] = await Promise.all([api<RecordItem[]>('/clinical/records'), api<PrescriptionItem[]>('/clinical/prescriptions'), api<LabItem[]>('/clinical/lab-orders'), api<InvoiceItem[]>('/clinical/invoices'), api<ReviewItem[]>('/clinical/reviews')]);
      setRecords(r); setPrescriptions(p); setLabs(l); setInvoices(i); setReviews(v);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load clinical information'); }
  }
  useEffect(() => {
    refresh();
    const handleFocus = () => refresh();
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, []);
  async function payInvoice(invoiceId: string) {
    setBusy(true); setError(''); setMessage('');
    try {
      const checkout = await api<{ checkoutUrl: string }>('/payments/invoices/' + invoiceId + '/checkout', { method: 'POST' });
      const destination = new URL(checkout.checkoutUrl);
      if (destination.protocol !== 'https:' || destination.hostname !== 'accept.paymob.com') throw new Error('Invalid payment checkout destination');
      window.location.assign(destination.toString());
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to start online payment'); setBusy(false); }
  }
  async function createRecord(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const created = await api<RecordItem>('/clinical/records', { method: 'POST', body: JSON.stringify({ appointmentId, diagnosis, symptoms, notes }) });
      setRecordId(created._id); setMessage('Medical record saved. You can now add a prescription or lab order.'); setDiagnosis(''); setSymptoms(''); setNotes(''); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save medical record'); }
    finally { setBusy(false); }
  }
  async function createPrescription(event: FormEvent) {
    event.preventDefault(); if (!recordId) return; setBusy(true); setError(''); setMessage('');
    try { await api('/clinical/prescriptions', { method: 'POST', body: JSON.stringify({ medicalRecordId: recordId, items: [{ medication, dosage, frequency, duration }] }) }); setMedication(''); setDosage(''); setFrequency(''); setDuration(''); setMessage('Prescription saved.'); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to save prescription'); }
    finally { setBusy(false); }
  }
  async function updateLabOrder(event: FormEvent) {
    event.preventDefault();
    if (!labToUpdateId || !labNextStatus) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await api(`/clinical/lab-orders/${labToUpdateId}/result`, {
        method: 'PATCH',
        body: JSON.stringify({ status: labNextStatus, ...(labResultSummary.trim() ? { resultSummary: labResultSummary.trim() } : {}) }),
      });
      setLabToUpdateId(''); setLabNextStatus(''); setLabResultSummary('');
      setMessage('Laboratory order updated.');
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to update laboratory order'); }
    finally { setBusy(false); }
  }

  async function submitReview(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try { await api('/clinical/reviews', { method: 'POST', body: JSON.stringify({ appointmentId: reviewAppointment, rating: Number(reviewRating), comment: reviewComment }) }); setReviewAppointment(''); setReviewComment(''); setMessage('Review submitted and is waiting for clinic approval.'); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to submit review'); }
    finally { setBusy(false); }
  }
  async function createLabOrder(event: FormEvent) {
    event.preventDefault(); if (!recordId) return; setBusy(true); setError(''); setMessage('');
    try { await api('/clinical/lab-orders', { method: 'POST', body: JSON.stringify({ medicalRecordId: recordId, tests: [{ name: labName }] }) }); setLabName(''); setMessage('Lab order created.'); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to create lab order'); }
    finally { setBusy(false); }
  }
  return <section className="panel table-panel clinical-workspace"><div className="panel-heading"><div><h2>Clinical information</h2><p>Medical records and care documents</p></div><button className="secondary-btn" onClick={refresh}><RefreshCw size={15}/> Refresh</button></div>
    {error && <div className="notice">{error}</div>}{message && <div className="notice success-notice">{message}</div>}
    {role === 'doctor' && <div className="clinical-entry-grid"><form className="admin-form" onSubmit={createRecord}><h3><FileText size={17}/> New medical record</h3><label>Completed appointment<select required value={appointmentId} onChange={e=>setAppointmentId(e.target.value)}><option value="">Choose patient visit</option>{appointments.filter(a=>a.status==='completed').map(a=><option key={a._id} value={a._id}>{a.patientId?.fullName || 'Patient'} · {new Date(a.startAt).toLocaleDateString()}</option>)}</select></label><label>Diagnosis<input required minLength={2} maxLength={2000} value={diagnosis} onChange={e=>setDiagnosis(e.target.value)}/></label><label>Symptoms<input value={symptoms} onChange={e=>setSymptoms(e.target.value)}/></label><label>Clinical notes<textarea value={notes} onChange={e=>setNotes(e.target.value)}/></label><button className="primary-btn" disabled={busy || !appointmentId}><Plus size={15}/> Save medical record</button></form>
      <div className="admin-form"><h3><Pill size={17}/> Prescription and lab order</h3><label>Medical record<select value={recordId} onChange={e=>setRecordId(e.target.value)}><option value="">Choose a record</option>{records.map(r=><option key={r._id} value={r._id}>{r.diagnosis} · {new Date(r.createdAt).toLocaleDateString()}</option>)}</select></label><form onSubmit={createPrescription}><label>Medication<input required value={medication} onChange={e=>setMedication(e.target.value)}/></label><label>Dosage<input required value={dosage} onChange={e=>setDosage(e.target.value)}/></label><label>Frequency<input required value={frequency} onChange={e=>setFrequency(e.target.value)}/></label><label>Duration<input required value={duration} onChange={e=>setDuration(e.target.value)}/></label><button className="primary-btn" disabled={busy || !recordId}><Plus size={15}/> Add prescription</button></form><form onSubmit={createLabOrder}><label>Lab test<input required value={labName} onChange={e=>setLabName(e.target.value)} placeholder="e.g. Complete blood count"/></label><button className="secondary-btn" disabled={busy || !recordId}><FlaskConical size={15}/> Request lab test</button></form>
        <form onSubmit={updateLabOrder}><h3><FlaskConical size={17}/> Update laboratory result</h3><label>Open lab order<select required value={labToUpdateId} onChange={e=>{const id=e.target.value;const item=labs.find(x=>x._id===id);setLabToUpdateId(id);setLabNextStatus(item?.status==='requested'?'sample_collected':item?.status==='sample_collected'?'processing':item?.status==='processing'?'completed':'');setLabResultSummary(item?.resultSummary??'');}}><option value="">Choose laboratory order</option>{labs.filter(item=>item.status!=='completed'&&item.status!=='cancelled').map(item=><option key={item._id} value={item._id}>{item.tests.map(test=>test.name).join(', ')} · {item.status}</option>)}</select></label><label>Next status<select required value={labNextStatus} onChange={e=>setLabNextStatus(e.target.value)}><option value="">Choose next status</option>{(labs.find(item=>item._id===labToUpdateId)?.status==='requested'?['sample_collected']:labs.find(item=>item._id===labToUpdateId)?.status==='sample_collected'?['processing']:labs.find(item=>item._id===labToUpdateId)?.status==='processing'?['completed']:[]).map(status=><option key={status} value={status}>{status.replaceAll('_',' ')}</option>)}</select></label><label>Result summary<textarea value={labResultSummary} onChange={e=>setLabResultSummary(e.target.value)} maxLength={3000} rows={3} placeholder="Required when completing the order"/></label><button className="secondary-btn" disabled={busy || !labToUpdateId || !labNextStatus || (labNextStatus==='completed'&&!labResultSummary.trim())}>Save lab update</button></form></div></div>}
    {role === 'patient' && <div className="clinical-entry-grid"><form className="admin-form" onSubmit={submitReview}><h3><Star size={17}/> Rate a completed visit</h3><label>Completed appointment<select required value={reviewAppointment} onChange={e=>setReviewAppointment(e.target.value)}><option value="">Choose a visit</option>{appointments.filter(a=>a.status==='completed' && !reviews.some(r=>r.appointmentId===a._id)).map(a=><option key={a._id} value={a._id}>{a.doctorId?.userId?.fullName || 'Doctor'} · {new Date(a.startAt).toLocaleDateString()}</option>)}</select></label><label>Rating<select value={reviewRating} onChange={e=>setReviewRating(e.target.value)}><option value="5">5 - Excellent</option><option value="4">4 - Very good</option><option value="3">3 - Good</option><option value="2">2 - Fair</option><option value="1">1 - Poor</option></select></label><label>Comment<textarea maxLength={1200} value={reviewComment} onChange={e=>setReviewComment(e.target.value)} placeholder="Share your experience"/></label><button className="primary-btn" disabled={busy || !reviewAppointment}><Star size={15}/> Submit review</button></form><div><h3><Star size={17}/> Your reviews</h3>{reviews.map(r=><article className="clinical-item" key={r._id}><strong>{'★'.repeat(r.rating)}{'☆'.repeat(5-r.rating)}</strong><p>{r.comment || 'No comment'}</p><small>{r.status} · {new Date(r.createdAt).toLocaleDateString()}</small></article>)}{!reviews.length && <p className="muted">No reviews submitted yet.</p>}</div></div>}
    {role === 'doctor' && <div className="clinical-entry-grid"><div><h3><Star size={17}/> Patient reviews</h3>{reviews.map(review=><article className="clinical-item" key={review._id}><strong>{'★'.repeat(review.rating)}{'☆'.repeat(5-review.rating)} · {review.patientId?.fullName || 'Patient'}</strong><p>{review.comment || 'No comment provided'}</p><small>{new Date(review.createdAt).toLocaleDateString()}</small></article>)}{!reviews.length && <p className="muted">No approved reviews yet.</p>}</div></div>}
    <div className="clinical-entry-grid"><div><h3><FileText size={17}/> Medical records</h3>{records.map(r=><article className="clinical-item" key={r._id}><strong>{r.diagnosis}</strong><p>{r.symptoms || 'No symptoms recorded'}</p><small>{new Date(r.createdAt).toLocaleString()}</small></article>)}{!records.length && <p className="muted">No medical records available.</p>}</div><div><h3><Pill size={17}/> Prescriptions</h3>{prescriptions.map(p=><article className="clinical-item" key={p._id}>{p.items.map((item,index)=><p key={index}><strong>{item.medication}</strong> · {item.dosage} · {item.frequency} · {item.duration}</p>)}<small>{new Date(p.createdAt).toLocaleString()}</small></article>)}{!prescriptions.length && <p className="muted">No prescriptions available.</p>}</div><div><h3><FlaskConical size={17}/> Laboratory</h3>{labs.map(l=><article className="clinical-item" key={l._id}><strong>{l.tests.map(t=>t.name).join(', ')}</strong><p>{l.status}</p>{l.resultSummary && <p>{l.resultSummary}</p>}</article>)}{!labs.length && <p className="muted">No lab orders available.</p>}</div><div><h3><Receipt size={17}/> Invoices & payment history</h3>{invoices.map(i=><article className="clinical-item" key={i._id}><strong>{i.invoiceNumber}</strong><p>Total: {i.total.toFixed(2)} EGP · Paid: {i.paidAmount.toFixed(2)} EGP · Balance: {Math.max(0, i.total-i.paidAmount).toFixed(2)} EGP</p><small>{i.status}</small>{Boolean(i.payments?.length) && <div className="invoice-payment-history"><strong>Payments</strong>{i.payments!.map((payment,index)=><p key={`${payment.reference ?? payment.paidAt}-${index}`}><span>{payment.amount.toFixed(2)} EGP · {payment.method.replaceAll('_',' ')}</span><small>{new Date(payment.paidAt).toLocaleString()}{payment.reference ? ` · Ref: ${payment.reference}` : ''}</small></p>)}</div>}{role === 'patient' && (i.status === 'unpaid' || i.status === 'partial') && <button className="primary-btn" disabled={busy} onClick={()=>payInvoice(i._id)}>Pay online</button>}</article>)}{!invoices.length && <p className="muted">No invoices available.</p>}</div></div>
  </section>;
}
