import { tr, fmtDate } from '../../lib/i18n';
import { money } from '../../lib/clinic';
import LoadError from '../../components/LoadError';
import { useEffect, useState, type FormEvent } from 'react';
import { Activity, FileText, FlaskConical, Receipt, RefreshCw } from 'lucide-react';
import { api } from '../../api';

type RecordItem = { _id: string; diagnosis: string; symptoms?: string; notes?: string; createdAt: string; patientId?: { fullName: string }; doctorId?: { userId?: { fullName: string } } };
type PrescriptionItem = { _id: string; items: Array<{ medication: string; dosage: string; frequency: string; duration: string }>; createdAt: string; patientId?: { fullName: string } };
type InvoiceItem = { _id: string; invoiceNumber: string; total: number; paidAmount: number; status: string; createdAt: string; patientId?: { fullName: string } };
type AppointmentItem = { _id: string; patientId?: { fullName: string }; startAt: string; status: string };
type LabItem = { _id: string; tests: Array<{ name: string }>; status: string; resultSummary?: string; createdAt: string; patientId?: { fullName: string } };
type ReviewItem = { _id: string; rating: number; comment?: string; status: string; createdAt: string; patientId?: { fullName: string }; doctorId?: { userId?: { fullName: string } } };

export default function ClinicalPage() {
  const [tab, setTab] = useState('records');
  const [records, setRecords] = useState<RecordItem[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionItem[]>([]);
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [labs, setLabs] = useState<LabItem[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [appointmentId, setAppointmentId] = useState('');
  const [description, setDescription] = useState('Consultation');
  const [unitPrice, setUnitPrice] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [discount, setDiscount] = useState('0');
  const [paymentInvoiceId, setPaymentInvoiceId] = useState('');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [busyId, setBusyId] = useState('');
  async function refresh() {
    setLoading(true);
    setLoadError('');
    try {
      const [r, p, i, l, a, v] = await Promise.all([
        api<RecordItem[]>('/clinical/records'),
        api<PrescriptionItem[]>('/clinical/prescriptions'),
        api<InvoiceItem[]>('/clinical/invoices'),
        api<LabItem[]>('/clinical/lab-orders'),
        api<AppointmentItem[]>('/appointments/admin/all?page=1&limit=100'),
        api<ReviewItem[]>('/clinical/reviews'),
      ]);
      setRecords(r); setPrescriptions(p); setInvoices(i); setLabs(l); setAppointments(a); setReviews(v);
    } catch (e) { setLoadError(e instanceof Error ? e.message : tr('Unable to load clinical data')); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); }, []);
  async function createInvoice(event: FormEvent) {
    event.preventDefault(); setError(''); setNotice('');
    if (!appointmentId || !unitPrice) { setError(tr('Choose a completed appointment and enter a unit price.')); return; }
    try { await api('/clinical/invoices', { method: 'POST', body: JSON.stringify({ appointmentId, items: [{ description, quantity: Number(quantity), unitPrice: Number(unitPrice) }], discount: Number(discount) }) }); setNotice(tr('Invoice created successfully.')); setUnitPrice(''); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : tr('Unable to create invoice')); }
  }
  async function recordPayment(event: FormEvent) {
    event.preventDefault(); setError(''); setNotice('');
    if (!paymentInvoiceId || !paymentAmount) { setError(tr('Choose an invoice and enter the amount you received.')); return; }
    try { await api(`/clinical/invoices/${paymentInvoiceId}/payments`, { method: 'POST', body: JSON.stringify({ amount: Number(paymentAmount), method: paymentMethod }) }); setNotice(tr('Payment recorded successfully.')); setPaymentAmount(''); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : tr('Unable to record payment')); }
  }
  /** Every clinical delete goes through the API guard first; the error text the guard returns is shown as-is. */
  async function removeRow(path: string, id: string, done: string) {
    setError(''); setNotice(''); setBusyId(id);
    try { await api(path, { method: 'DELETE' }); setNotice(done); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : tr('Unable to delete this record')); }
    finally { setBusyId(''); }
  }
  function deleteButton(path: string, id: string, done: string, disabled = false, hint?: string) {
    return <button className="text-link danger-link" disabled={disabled || busyId === id} title={hint} onClick={() => void removeRow(path, id, done)}>{busyId === id ? tr('Deleting…') : tr('Delete')}</button>;
  }
  async function moderateReview(id: string, status: 'approved' | 'rejected') {
    setError(''); setNotice('');
    try { await api(`/clinical/reviews/${id}/moderation`, { method: 'PATCH', body: JSON.stringify({ status }) }); setNotice(`${tr('Review')} ${tr(status)}.`); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : tr('Unable to update review')); }
  }
  const tabs = [{ key: 'records', label: tr('Medical records'), Icon: FileText }, { key: 'prescriptions', label: tr('Prescriptions'), Icon: Activity }, { key: 'labs', label: tr('Lab orders'), Icon: FlaskConical }, { key: 'invoices', label: tr('Invoices'), Icon: Receipt }, { key: 'reviews', label: tr('Reviews'), Icon: Activity }];
  return <div className="page"><div className="page-heading"><div><div className="eyebrow">{tr('PATIENT CARE')}</div><h1>{tr('Clinical records')}</h1><p>{tr('Review medical records, prescriptions, laboratory orders and invoices.')}</p></div><button className="secondary-btn" onClick={refresh}><RefreshCw size={16}/> {tr('Refresh')}</button></div>
    {loadError && <LoadError message={loadError} onRetry={()=>void refresh()} retrying={loading}/>}{error && <div className="notice">{error}</div>}{notice && <div className="notice success-notice">{notice}</div>}
    <div className="filter-row">{tabs.map(({key,label,Icon}) => <button key={key} className={`clinical-tab ${tab===key?'is-active':''}`} onClick={()=>setTab(key)}><Icon size={15}/> {label}</button>)}</div>
    {tab==='invoices' && <div className="clinical-entry-grid"><form className="admin-form" onSubmit={createInvoice}><h3>{tr('Create invoice')}</h3><label>{tr('Appointment')}<select required value={appointmentId} onChange={e=>setAppointmentId(e.target.value)}><option value="">{tr('Choose appointment')}</option>{appointments.filter(a=>a.status==='completed').map(a=><option key={a._id} value={a._id}>{a.patientId?.fullName || tr('Patient')} · {fmtDate(a.startAt)}</option>)}</select></label><label>{tr('Description')}<input required value={description} onChange={e=>setDescription(e.target.value)}/></label><label>{tr('Quantity')}<input type="number" min="1" value={quantity} onChange={e=>setQuantity(e.target.value)}/></label><label>{tr('Unit price')}<input type="number" min="0" step="0.01" required value={unitPrice} onChange={e=>setUnitPrice(e.target.value)}/></label><label>{tr('Discount')}<input type="number" min="0" step="0.01" value={discount} onChange={e=>setDiscount(e.target.value)}/></label><button type="submit" className="primary-btn">{tr('Create invoice')}</button></form><form className="admin-form" onSubmit={recordPayment}><h3>{tr('Record payment')}</h3><label>{tr('Invoice')}<select required value={paymentInvoiceId} onChange={e=>setPaymentInvoiceId(e.target.value)}><option value="">{tr('Choose invoice')}</option>{invoices.filter(i=>i.status==='unpaid'||i.status==='partial').map(i=><option key={i._id} value={i._id}>{i.invoiceNumber} {tr('· Balance')} {(i.total-i.paidAmount).toFixed(2)}</option>)}</select></label><label>{tr('Amount')}<input type="number" min="0.01" step="0.01" required value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)}/></label><label>{tr('Method')}<select value="cash" disabled title={tr('Payments are recorded as cash at the clinic.')}><option value="cash">{tr('Cash')}</option></select><small>{tr('The clinic records payments in cash.')}</small></label><button type="submit" className="primary-btn">{tr('Record payment')}</button></form></div>}
    <section className="panel table-panel">{loading ? <div className="empty-state">{tr('Loading clinical data…')}</div> : tab==='records' ? <div className="table-overflow"><table><thead><tr><th>{tr('Patient')}</th><th>{tr('Diagnosis')}</th><th>{tr('Symptoms')}</th><th>{tr('Doctor')}</th><th>{tr('Date')}</th><th>{tr('Action')}</th></tr></thead><tbody>{records.map(x=><tr key={x._id}><td>{x.patientId?.fullName || '—'}</td><td>{x.diagnosis}</td><td>{x.symptoms || '—'}</td><td>{x.doctorId?.userId?.fullName || '—'}</td><td>{fmtDate(x.createdAt)}</td><td>{deleteButton(`/clinical/records/${x._id}`, x._id, tr('Medical record deleted.'), false, tr('Only a record with no prescriptions, lab orders or invoices can be deleted.'))}</td></tr>)}</tbody></table>{!records.length && <div className="empty-state">{tr('No medical records found.')}</div>}</div> : tab==='prescriptions' ? <div className="table-overflow"><table><thead><tr><th>{tr('Patient')}</th><th>{tr('Medication')}</th><th>{tr('Dosage')}</th><th>{tr('Frequency')}</th><th>{tr('Duration')}</th><th>{tr('Date')}</th><th>{tr('Action')}</th></tr></thead><tbody>{prescriptions.flatMap(x=>x.items.map((item,index)=><tr key={`${x._id}-${index}`}><td>{x.patientId?.fullName || '—'}</td><td>{item.medication}</td><td>{item.dosage}</td><td>{item.frequency}</td><td>{item.duration}</td><td>{fmtDate(x.createdAt)}</td><td>{index === 0 ? deleteButton(`/clinical/prescriptions/${x._id}`, x._id, tr('Prescription deleted.')) : '—'}</td></tr>))}</tbody></table>{!prescriptions.length && <div className="empty-state">{tr('No prescriptions found.')}</div>}</div> : tab==='labs' ? <div className="table-overflow"><table><thead><tr><th>{tr('Patient')}</th><th>{tr('Tests')}</th><th>{tr('Status')}</th><th>{tr('Result')}</th><th>{tr('Date')}</th><th>{tr('Action')}</th></tr></thead><tbody>{labs.map(x=><tr key={x._id}><td>{x.patientId?.fullName || '—'}</td><td>{x.tests.map(t=>t.name).join(', ')}</td><td>{x.status}</td><td>{x.resultSummary || '—'}</td><td>{fmtDate(x.createdAt)}</td><td>{deleteButton(`/clinical/lab-orders/${x._id}`, x._id, tr('Lab order deleted.'), !['requested','cancelled'].includes(x.status), tr('A lab order already in progress or completed stays in the record.'))}</td></tr>)}</tbody></table>{!labs.length && <div className="empty-state">{tr('No lab orders found.')}</div>}</div> : tab==='invoices' ? <div className="table-overflow"><table><thead><tr><th>{tr('Invoice')}</th><th>{tr('Patient')}</th><th>{tr('Total')}</th><th>{tr('Paid')}</th><th>{tr('Balance')}</th><th>{tr('Status')}</th><th>{tr('Action')}</th></tr></thead><tbody>{invoices.map(x=><tr key={x._id}><td>{x.invoiceNumber}</td><td>{x.patientId?.fullName || '—'}</td><td>{money(x.total)}</td><td>{money(x.paidAmount)}</td><td>{money(x.total-x.paidAmount)}</td><td>{x.status}</td><td>{deleteButton(`/clinical/invoices/${x._id}`, x._id, tr('Invoice deleted.'), x.paidAmount > 0, tr('An invoice with a payment recorded cannot be deleted. Void it instead.'))}</td></tr>)}</tbody></table>{!invoices.length && <div className="empty-state">{tr('No invoices found.')}</div>}</div> : <div className="table-overflow"><table><thead><tr><th>{tr('Patient')}</th><th>{tr('Doctor')}</th><th>{tr('Rating')}</th><th>{tr('Comment')}</th><th>{tr('Status')}</th><th>{tr('Actions')}</th></tr></thead><tbody>{reviews.map(x=><tr key={x._id}><td>{x.patientId?.fullName || '—'}</td><td>{x.doctorId?.userId?.fullName || '—'}</td><td>{x.rating}/5</td><td>{x.comment || '—'}</td><td>{x.status}</td><td>{x.status==='pending' ? <><button className="text-link" onClick={()=>moderateReview(x._id,'approved')}>{tr('Approve')}</button><button className="text-link danger-link" onClick={()=>moderateReview(x._id,'rejected')}>{tr('Reject')}</button></> : '—'}</td></tr>)}</tbody></table>{!reviews.length && <div className="empty-state">{tr('No reviews found.')}</div>}</div>}</section>
  </div>;
}
