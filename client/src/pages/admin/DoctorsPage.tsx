import ResourcePage from './ResourcePage';


export default function DoctorsPage() {
  return (
    <ResourcePage
      title="Doctors & staff"
      description="Review practitioners, specialties, and booking status."
      endpoint="/admin/manage/doctors"
      resource="doctors"
    />
  );
}
