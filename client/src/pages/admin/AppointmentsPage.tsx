import ResourcePage from './ResourcePage';


export default function AppointmentsPage() {
  return (
    <ResourcePage
      title="Appointments"
      description="Review bookings and visit status."
      endpoint="/appointments/admin/all"
      resource="appointments"
    />
  );
}
