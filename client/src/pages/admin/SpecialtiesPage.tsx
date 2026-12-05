import { tr } from '../../lib/i18n';
import LoadError from '../../components/LoadError';
import { useEffect, useState, type FormEvent } from 'react';
import { Activity, Check } from 'lucide-react';
import { api } from '../../api';
import type { SpecialtyRow } from '../../types';

export default function SpecialtiesPage() {
  const [items, setItems] = useState<SpecialtyRow[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [descriptionAr, setDescriptionAr] = useState('');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const load = () => { setLoadError(''); return api<SpecialtyRow[]>('/admin/manage/specialties').then(setItems).catch(e=>setLoadError(e instanceof Error ? e.message : tr('Unable to load specialties'))); };
  useEffect(()=>{void load();},[]);
  async function create(e: FormEvent) {
    e.preventDefault(); setBusy('create'); setError(''); setNotice('');
    try { await api('/admin/manage/specialties',{method:'POST',body:JSON.stringify({name,nameAr:nameAr.trim()||undefined,description:description||undefined,descriptionAr:descriptionAr.trim()||undefined,isActive:true})}); setName('');setDescription('');setNameAr('');setDescriptionAr('');setNotice(tr('Specialty created successfully.'));await load(); }
    catch(e){setError(e instanceof Error?e.message:tr('Unable to create specialty'));} finally{setBusy('');}
  }
  async function toggle(item: SpecialtyRow) {
    setBusy(item._id);setError('');setNotice('');
    try { await api(`/admin/manage/specialties/${item._id}`,{method:'PATCH',body:JSON.stringify({isActive:item.isActive===false})});setNotice((item.isActive===false?tr('Specialty activated.'):tr('Specialty deactivated.')));await load(); }
    catch(e){setError(e instanceof Error?e.message:tr('Unable to update specialty'));}finally{setBusy('');}
  }
  async function remove(item: SpecialtyRow) {
    setBusy(item._id);setError('');setNotice('');
    try { await api(`/admin/manage/specialties/${item._id}`,{method:'DELETE'});setNotice(tr('Specialty deleted.'));await load(); }
    catch(e){setError(e instanceof Error?e.message:tr('Unable to delete specialty'));}finally{setBusy('');}
  }
  return <div className="page simple-page"><div className="page-heading"><div><div className="eyebrow">{tr('CLINIC CONFIGURATION')}</div><h1>{tr('Specialties')}</h1><p>{tr('Maintain the specialties available for doctor profiles and appointment discovery.')}</p></div><button className="secondary-btn" onClick={()=>void load()}><Activity size={16}/> {tr('Refresh')}</button></div>
    {loadError&&<LoadError message={loadError} onRetry={()=>void load()}/>}{error&&<div className="notice"><Activity size={17}/><span>{error}</span></div>}{notice&&<div className="notice success-notice"><Check size={17}/><span>{notice}</span></div>}
    <section className="panel form-panel"><div className="panel-heading"><div><h2>{tr('Add a specialty')}</h2><p>{tr('Specialty names must be unique.')}</p></div></div><form className="admin-form" onSubmit={create}><label>{tr('Specialty name')}<input value={name} onChange={e=>setName(e.target.value)} minLength={2} maxLength={100} required/></label><label>{tr('Description (optional)')}<input value={description} onChange={e=>setDescription(e.target.value)} maxLength={1000}/></label><label>{tr('Arabic name (optional)')}<input value={nameAr} onChange={e=>setNameAr(e.target.value)} maxLength={100} dir="rtl"/></label><label>{tr('Arabic description (optional)')}<input value={descriptionAr} onChange={e=>setDescriptionAr(e.target.value)} maxLength={1000} dir="rtl"/></label><div className="form-wide form-actions"><button className="primary-btn" disabled={busy==='create'}>{busy==='create'?tr('Saving…'):tr('Create specialty')}</button></div></form></section>
    <section className="panel table-panel"><div className="panel-heading"><div><h2>{tr('Available specialties')}</h2><p>{items.length} {tr('records')}</p></div></div><div className="table-overflow"><table><thead><tr><th>{tr('Name')}</th><th>{tr('Description')}</th><th>{tr('Status')}</th><th>{tr('Action')}</th></tr></thead><tbody>{items.map(item=><tr key={item._id}><td><strong>{item.name}</strong>{item.nameAr&&<small className="date-sub" dir="rtl">{item.nameAr}</small>}</td><td>{item.description||'—'}{item.descriptionAr&&<small className="date-sub" dir="rtl">{item.descriptionAr}</small>}</td><td><span className={`status ${item.isActive===false?'status-cancelled':'status-confirmed'}`}><i/>{item.isActive===false?tr('Inactive'):tr('Active')}</span></td><td><div className="row-actions"><button className={`text-link ${item.isActive!==false?'danger-link':''}`} disabled={busy===item._id} onClick={()=>void toggle(item)}>{busy===item._id?tr('Saving…'):item.isActive===false?tr('Activate'):tr('Deactivate')}</button><button className="text-link danger-link" disabled={busy===item._id} title={tr('Only an unused specialty can be deleted.')} onClick={()=>void remove(item)}>{tr('Delete')}</button></div></td></tr>)}{!items.length&&<tr><td colSpan={4} className="empty-state">{loadError?tr('Records could not be loaded. Use Try again above.'):tr('No specialties created yet.')}</td></tr>}</tbody></table></div></section>
  </div>;
}
