import { useEffect, useState } from 'react';
import { Users, Settings, UserPlus, AlertCircle } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/Modal';

export default function AdminManagementPage() {
  const { refreshSystem } = useAuth();
  const [users, setUsers] = useState([]);
  const [roleFilter, setRoleFilter] = useState('all');
  const [settings, setSettings] = useState(null);
  const [staffModal, setStaffModal] = useState(false);
  const [staffForm, setStaffForm] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    role: 'mechanic',
    specialization: '',
  });
  const [staffError, setStaffError] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadData = async () => {
    try {
      const [uRes, sRes] = await Promise.all([api.get('/users'), api.get('/settings')]);
      setUsers(uRes.data.users);
      setSettings(sRes.data.settings);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load management data');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openStaffModal = () => {
    setStaffError('');
    setStaffModal(true);
  };

  const closeStaffModal = () => {
    setStaffError('');
    setStaffModal(false);
  };

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    setStaffError('');

    if (!staffForm.name.trim()) {
      setStaffError('Full name is required.');
      return;
    }
    if (!staffForm.email.trim()) {
      setStaffError('Email address is required.');
      return;
    }
    if ((staffForm.password || '').length < 8) {
      setStaffError('Password must be at least 8 characters long.');
      return;
    }
    if (!staffForm.phone.trim()) {
      setStaffError('Phone number is required for all staff accounts.');
      return;
    }
    if (staffForm.role === 'mechanic' && !staffForm.specialization.trim()) {
      setStaffError('Specialization is required when creating a Mechanic account.');
      return;
    }

    try {
      await api.post('/users/staff', {
        ...staffForm,
        name: staffForm.name.trim(),
        email: staffForm.email.trim(),
        phone: staffForm.phone.trim(),
        specialization: staffForm.role === 'mechanic' ? staffForm.specialization.trim() : '',
      });
      setStaffModal(false);
      setStaffError('');
      setStaffForm({ name: '', email: '', password: '', phone: '', role: 'mechanic', specialization: '' });
      setMessage('Staff member created');
      await loadData();
    } catch (err) {
      setStaffError(err.response?.data?.message || 'Failed to create staff');
    }
  };

  const handleToggleActive = async (u) => {
    await api.patch(`/users/${u._id}`, { isActive: !u.isActive });
    await loadData();
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.put('/settings', settings);
      setMessage('Garage system settings saved');
      await refreshSystem();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save settings');
    }
  };

  const filteredUsers = roleFilter === 'all' ? users : users.filter((u) => u.role === roleFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Users, Staff & Garage Settings</h1>
          <p className="text-sm text-slate-400">
            Manage customers, mechanics, support agents, and tax/loyalty rules.
          </p>
        </div>
        <button type="button" onClick={openStaffModal} className="btn-primary text-xs">
          <UserPlus className="w-4 h-4" /> Add Staff Member
        </button>
      </div>

      {message && (
        <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-3 text-sm text-emerald-300">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {/* Users Table */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-amber-400" /> User Directory ({filteredUsers.length})
          </h2>
          <div className="flex gap-1.5">
            {['all', 'customer', 'mechanic', 'support', 'admin'].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`px-2.5 py-1 rounded-lg text-xs capitalize border ${roleFilter === r
                  ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                  : 'bg-slate-950 text-slate-300 border-slate-800'
                  }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-800">
                <th className="pb-2">Name</th>
                <th className="pb-2">Email</th>
                <th className="pb-2">Role</th>
                <th className="pb-2">Details</th>
                <th className="pb-2">Status</th>
                <th className="pb-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredUsers.map((u) => (
                <tr key={u._id}>
                  <td className="py-2.5 font-medium text-white">{u.name}</td>
                  <td className="py-2.5 text-slate-300">{u.email}</td>
                  <td className="py-2.5 capitalize text-amber-300">{u.role}</td>
                  <td className="py-2.5 text-slate-400">
                    {u.role === 'mechanic'
                      ? `${u.specialization || 'General'}${u.phone ? ` • ${u.phone}` : ''}`
                      : u.role === 'customer'
                        ? `${u.loyaltyPoints} pts • ${u.marketingOptOut ? 'Mkt Opt-Out' : 'Mkt Active'}`
                        : u.phone || '—'}
                  </td>
                  <td className="py-2.5">
                    <span className={u.isActive ? 'text-emerald-400' : 'text-red-400'}>
                      {u.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(u)}
                      className="btn-secondary text-[11px] px-2.5 py-1"
                    >
                      {u.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Garage System Settings */}
      {settings && (
        <form onSubmit={handleSaveSettings} className="card p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Settings className="w-4 h-4 text-amber-400" /> Basic Garage Settings
          </h2>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Garage Name</label>
              <input
                type="text"
                className="input-field text-xs"
                value={settings.garageName}
                onChange={(e) => setSettings({ ...settings, garageName: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Contact Phone</label>
              <input
                type="text"
                className="input-field text-xs"
                value={settings.phone}
                onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">GSTIN</label>
              <input
                type="text"
                className="input-field text-xs"
                value={settings.gstin}
                onChange={(e) => setSettings({ ...settings, gstin: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Garage Address</label>
            <input
              type="text"
              className="input-field text-xs"
              value={settings.address}
              onChange={(e) => setSettings({ ...settings, address: e.target.value })}
            />
          </div>
          <div className="grid sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Tax Rate (%)</label>
              <input
                type="number"
                min={0}
                max={50}
                className="input-field text-xs"
                value={settings.taxRate}
                onChange={(e) => setSettings({ ...settings, taxRate: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Pts per INR 100</label>
              <input
                type="number"
                min={0}
                className="input-field text-xs"
                value={settings.pointsPerHundred}
                onChange={(e) => setSettings({ ...settings, pointsPerHundred: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Max Redeem (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                className="input-field text-xs"
                value={settings.maxRedeemPercentage}
                onChange={(e) => setSettings({ ...settings, maxRedeemPercentage: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Slot Capacity</label>
              <input
                type="number"
                min={1}
                className="input-field text-xs"
                value={settings.maxBookingsPerSlot}
                onChange={(e) => setSettings({ ...settings, maxBookingsPerSlot: Number(e.target.value) })}
              />
            </div>
          </div>
          <button type="submit" className="btn-primary text-xs">
            Save Garage Settings
          </button>
        </form>
      )}

      <Modal open={staffModal} onClose={closeStaffModal} title="Create Staff Account">
        <form onSubmit={handleCreateStaff} className="space-y-3.5">
          {staffError && (
            <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
              <span>{staffError}</span>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Full Name *</label>
              <input
                type="text"
                required
                className="input-field"
                value={staffForm.name}
                onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Role *</label>
              <select
                className="input-field"
                value={staffForm.role}
                onChange={(e) =>
                  setStaffForm({
                    ...staffForm,
                    role: e.target.value,
                    specialization: e.target.value === 'mechanic' ? staffForm.specialization : '',
                  })
                }
              >
                <option value="mechanic">Mechanic</option>
                <option value="support">Support Agent</option>
                <option value="admin">Admin</option>
              </select>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Email *</label>
              <input
                type="email"
                required
                className="input-field"
                value={staffForm.email}
                onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Password (min 8 chars) *</label>
              <input
                type="password"
                required
                minLength={8}
                placeholder="At least 8 characters"
                className="input-field"
                value={staffForm.password}
                onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
              />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Phone *</label>
              <input
                type="tel"
                required
                placeholder="+91 98110 00000"
                className="input-field"
                value={staffForm.phone}
                onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
              />
            </div>
            {staffForm.role === 'mechanic' && (
              <div>
                <label className="block text-xs text-slate-300 mb-1">Specialization *</label>
                <input
                  type="text"
                  required
                  placeholder="Engine & Brakes"
                  className="input-field"
                  value={staffForm.specialization}
                  onChange={(e) => setStaffForm({ ...staffForm, specialization: e.target.value })}
                />
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={closeStaffModal} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Create Staff
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}