// Daftar menu (PRD §12). `owner: true` = hanya tampil untuk owner.
// Layanan & Pengguna di HP berada di halaman Menu; di laptop langsung di sidebar.
export const NAV_UTAMA = [
  { to: '/orders', label: 'Order', icon: 'order' },
  { to: '/expenses', label: 'Pengeluaran', icon: 'expense', owner: true },
  { to: '/fees', label: 'Fee Saya', icon: 'fee' },
  { to: '/dashboard', label: 'Dashboard', icon: 'dashboard', owner: true },
];
export const NAV_MENU = [
  { to: '/services', label: 'Layanan', icon: 'service', owner: true },
  { to: '/users', label: 'Pengguna', icon: 'user', owner: true },
];

export const untukPeran = (items, peran) => items.filter((i) => !i.owner || peran === 'owner');
