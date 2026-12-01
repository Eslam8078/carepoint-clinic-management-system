import ResourcePage from './ResourcePage';


export default function PatientsPage() {
  return (
    <ResourcePage
      title="Patients"
      description="Review patient profiles and account status."
      endpoint="/admin/manage/patients"
      resource="patients"
    />
  );
}
