export default function StatusBadge({ status }) {
  const selesai = status === 'Selesai';
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        selesai ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'
      }`}
    >
      {status}
    </span>
  );
}
