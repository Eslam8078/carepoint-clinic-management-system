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
  const [editing, setEditing] = useState<{ id: string; name: string; nameAr: string; description: string; descriptionAr: string } | null>(null);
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
  /** Renaming a specialty, including its Arabic name, without leaving the table. */
  async function saveEdit() {
    if (!editing) return;
    setBusy('edit'); setError(''); setNotice('');
    try {
      await api(`/admin/manage/specialties/${editing.id}`, { method: 'PATCH', body: JSON.stringify({
        name: editing.name.trim(), nameAr: editing.nameAr.trim() || undefined,
        description: editing.description.trim() || undefined, descriptionAr: editing.descriptionAr.trim() || undefined,
      }) });
      setNotice(tr('Specialty updated.')); setEditing(null); await load();
    } catch (e) { setError(e instanceof Error ? e.message : tr('Unable to update specialty')); }
    finally { setBusy(''); }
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
    <section className="panel table-panel"><div className="panel-heading"><div><h2>{tr('Available specialties')}</h2><p>{items.length} {tr('records')}</p></div></div><div className="table-overflow"><table><thead><tr><th>{tr('Name')}</th><th>{tr('Description')}</th><th>{tr('Status')}</th><th>{tr('Action')}</th></tr></thead><tbody>{items.map(item=>{const isEditing=editing?.id===item._id; return <tr key={item._id}>
      <td>{isEditing ? <><input className="inline-edit" value={editing.name} minLength={2} maxLength={100} onChange={e=>setEditing({...editing,name:e.target.value})}/><input className="inline-edit" dir="rtl" value={editing.nameAr} maxLength={100} placeholder={tr('Arabic name (optional)')} onChange={e=>setEditing({...editing,nameAr:e.target.value})}/></> : <><strong>{item.name}</strong>{item.nameAr&&<small className="date-sub" dir="rtl">{item.nameAr}</small>}</>}</td>
      <td>{isEditing ? <><input className="inline-edit" value={editing.description} maxLength={1000} onChange={e=>setEditing({...editing,description:e.target.value})}/><input className="inline-edit" dir="rtl" value={editing.descriptionAr} maxLength={1000} placeholder={tr('Arabic description (optional)')} onChange={e=>setEditing({...editing,descriptionAr:e.target.value})}/></> : <>{item.description||'—'}{item.descriptionAr&&<small className="date-sub" dir="rtl">{item.descriptionAr}</small>}</>}</td>
      <td><span className={`status ${item.isActive===false?'status-cancelled':'status-confirmed'}`}><i/>{item.isActive===false?tr('Inactive'):tr('Active')}</span></td>
      <td><div className="row-actions">{isEditing ? <><button className="text-link" disabled={busy==='edit'||editing.name.trim().length<2} onClick={()=>void saveEdit()}>{busy==='edit'?tr('Saving…'):tr('Save')}</button><button className="text-link" disabled={busy==='edit'} onClick={()=>setEditing(null)}>{tr('Cancel')}</button></> : <><button className="text-link" onClick={()=>setEditing({id:item._id,name:item.name,nameAr:item.nameAr||'',description:item.description||'',descriptionAr:item.descriptionAr||''})}>{tr('Edit')}</button><button className={`text-link ${item.isActive!==false?'danger-link':''}`} disabled={busy===item._id} onClick={()=>void toggle(item)}>{busy===item._id?tr('Saving…'):item.isActive===false?tr('Activate'):tr('Deactivate')}</button><button className="text-link danger-link" disabled={busy===item._id} title={tr('Only an unused specialty can be deleted.')} onClick={()=>void remove(item)}>{tr('Delete')}</button></>}</div></td>
    </tr>;})}{!items.length&&<tr><td colSpan={4} className="empty-state">{loadError?tr('Records could not be loaded. Use Try again above.'):tr('No specialties created yet.')}</td></tr>}</tbody></table></div></section>
  </div>;
}
