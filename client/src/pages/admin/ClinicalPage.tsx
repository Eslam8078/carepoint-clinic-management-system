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
  async function refresh() {
    setLoading(true);
    setError('');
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
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load clinical data'); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); }, []);
  async function createInvoice(event: FormEvent) {
    event.preventDefault(); setError(''); setNotice('');
    try { await api('/clinical/invoices', { method: 'POST', body: JSON.stringify({ appointmentId, items: [{ description, quantity: Number(quantity), unitPrice: Number(unitPrice) }], discount: Number(discount) }) }); setNotice('Invoice created successfully.'); setUnitPrice(''); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to create invoice'); }
  }
  async function recordPayment(event: FormEvent) {
    event.preventDefault(); setError(''); setNotice('');
    try { await api(`/clinical/invoices/${paymentInvoiceId}/payments`, { method: 'POST', body: JSON.stringify({ amount: Number(paymentAmount), method: paymentMethod }) }); setNotice('Payment recorded successfully.'); setPaymentAmount(''); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to record payment'); }
  }
  async function moderateReview(id: string, status: 'approved' | 'rejected') {
    setError(''); setNotice('');
    try { await api(`/clinical/reviews/${id}/moderation`, { method: 'PATCH', body: JSON.stringify({ status }) }); setNotice(`Review ${status}.`); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to update review'); }
  }
  const tabs = [{ key: 'records', label: 'Medical records', Icon: FileText }, { key: 'prescriptions', label: 'Prescriptions', Icon: Activity }, { key: 'labs', label: 'Lab orders', Icon: FlaskConical }, { key: 'invoices', label: 'Invoices', Icon: Receipt }, { key: 'reviews', label: 'Reviews', Icon: Activity }];
  return <div className="page-content"><div className="page-heading"><div><div className="eyebrow">PATIENT CARE</div><h1>Clinical records</h1><p>Review medical records, prescriptions, laboratory orders and invoices.</p></div><button className="secondary-btn" onClick={refresh}><RefreshCw size={16}/> Refresh</button></div>
    {error && <div className="notice">{error}</div>}{notice && <div className="notice success-notice">{notice}</div>}
    <div className="filter-row">{tabs.map(({key,label,Icon}) => <button key={key} className={`filter-chip ${tab===key?'filter-chip-active':''}`} onClick={()=>setTab(key)}><Icon size={15}/> {label}</button>)}</div>
    {tab==='invoices' && <div className="clinical-entry-grid"><form className="admin-form" onSubmit={createInvoice}><h3>Create invoice</h3><label>Appointment<select required value={appointmentId} onChange={e=>setAppointmentId(e.target.value)}><option value="">Choose appointment</option>{appointments.filter(a=>a.status==='completed').map(a=><option key={a._id} value={a._id}>{a.patientId?.fullName || 'Patient'} · {new Date(a.startAt).toLocaleDateString()}</option>)}</select></label><label>Description<input required value={description} onChange={e=>setDescription(e.target.value)}/></label><label>Quantity<input type="number" min="1" value={quantity} onChange={e=>setQuantity(e.target.value)}/></label><label>Unit price<input type="number" min="0" step="0.01" required value={unitPrice} onChange={e=>setUnitPrice(e.target.value)}/></label><label>Discount<input type="number" min="0" step="0.01" value={discount} onChange={e=>setDiscount(e.target.value)}/></label><button className="primary-btn" disabled={!appointmentId || !unitPrice}>Create invoice</button></form><form className="admin-form" onSubmit={recordPayment}><h3>Record payment</h3><label>Invoice<select required value={paymentInvoiceId} onChange={e=>setPaymentInvoiceId(e.target.value)}><option value="">Choose invoice</option>{invoices.filter(i=>i.status==='unpaid'||i.status==='partial').map(i=><option key={i._id} value={i._id}>{i.invoiceNumber} · Balance {(i.total-i.paidAmount).toFixed(2)}</option>)}</select></label><label>Amount<input type="number" min="0.01" step="0.01" required value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)}/></label><label>Method<select value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)}><option value="cash">Cash</option><option value="card">Card</option><option value="bank_transfer">Bank transfer</option></select></label><button className="primary-btn" disabled={!paymentInvoiceId || !paymentAmount}>Record payment</button></form></div>}
    <section className="panel table-panel">{loading ? <div className="empty-state">Loading clinical data…</div> : tab==='records' ? <div className="table-overflow"><table><thead><tr><th>Patient</th><th>Diagnosis</th><th>Symptoms</th><th>Doctor</th><th>Date</th></tr></thead><tbody>{records.map(x=><tr key={x._id}><td>{x.patientId?.fullName || '—'}</td><td>{x.diagnosis}</td><td>{x.symptoms || '—'}</td><td>{x.doctorId?.userId?.fullName || '—'}</td><td>{new Date(x.createdAt).toLocaleDateString()}</td></tr>)}</tbody></table>{!records.length && <div className="empty-state">No medical records found.</div>}</div> : tab==='prescriptions' ? <div className="table-overflow"><table><thead><tr><th>Patient</th><th>Medication</th><th>Dosage</th><th>Frequency</th><th>Duration</th><th>Date</th></tr></thead><tbody>{prescriptions.flatMap(x=>x.items.map((item,index)=><tr key={`${x._id}-${index}`}><td>{x.patientId?.fullName || '—'}</td><td>{item.medication}</td><td>{item.dosage}</td><td>{item.frequency}</td><td>{item.duration}</td><td>{new Date(x.createdAt).toLocaleDateString()}</td></tr>))}</tbody></table>{!prescriptions.length && <div className="empty-state">No prescriptions found.</div>}</div> : tab==='labs' ? <div className="table-overflow"><table><thead><tr><th>Patient</th><th>Tests</th><th>Status</th><th>Result</th><th>Date</th></tr></thead><tbody>{labs.map(x=><tr key={x._id}><td>{x.patientId?.fullName || '—'}</td><td>{x.tests.map(t=>t.name).join(', ')}</td><td>{x.status}</td><td>{x.resultSummary || '—'}</td><td>{new Date(x.createdAt).toLocaleDateString()}</td></tr>)}</tbody></table>{!labs.length && <div className="empty-state">No lab orders found.</div>}</div> : tab==='invoices' ? <div className="table-overflow"><table><thead><tr><th>Invoice</th><th>Patient</th><th>Total</th><th>Paid</th><th>Balance</th><th>Status</th></tr></thead><tbody>{invoices.map(x=><tr key={x._id}><td>{x.invoiceNumber}</td><td>{x.patientId?.fullName || '—'}</td><td>{x.total.toFixed(2)}</td><td>{x.paidAmount.toFixed(2)}</td><td>{(x.total-x.paidAmount).toFixed(2)}</td><td>{x.status}</td></tr>)}</tbody></table>{!invoices.length && <div className="empty-state">No invoices found.</div>}</div> : <div className="table-overflow"><table><thead><tr><th>Patient</th><th>Doctor</th><th>Rating</th><th>Comment</th><th>Status</th><th>Actions</th></tr></thead><tbody>{reviews.map(x=><tr key={x._id}><td>{x.patientId?.fullName || '—'}</td><td>{x.doctorId?.userId?.fullName || '—'}</td><td>{x.rating}/5</td><td>{x.comment || '—'}</td><td>{x.status}</td><td>{x.status==='pending' ? <><button className="text-link" onClick={()=>moderateReview(x._id,'approved')}>Approve</button><button className="text-link danger-link" onClick={()=>moderateReview(x._id,'rejected')}>Reject</button></> : '—'}</td></tr>)}</tbody></table>{!reviews.length && <div className="empty-state">No reviews found.</div>}</div>}</section>
  </div>;
}
