import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Edit2, Trash2, Clock, Wrench } from 'lucide-react';
import api, { formatCurrency } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/Modal';

const CATEGORIES = [
  'Periodic Maintenance',
  'Engine & Transmission',
  'Brakes & Suspension',
  'AC & Electrical',
  'Tires & Alignment',
  'Detailing & Body',
  'Diagnostics',
];

const EMPTY_FORM = {
  name: '',
  category: CATEGORIES[0],
  description: '',
  estimatedDurationMinutes: 60,
  price: '',
  isActive: true,
};

export default function ServicesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'admin';

  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');

  const loadServices = async () => {
    setLoading(true);
    try {
      const res = await api.get(isAdmin ? '/services?all=true' : '/services');
      setServices(res.data.services);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load services');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadServices();
  }, [isAdmin]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setError('');
    setModalOpen(true);
  };

  const openEdit = (svc) => {
    setEditing(svc);
    setForm({
      name: svc.name,
      category: svc.category,
      description: svc.description,
      estimatedDurationMinutes: svc.estimatedDurationMinutes,
      price: svc.price,
      isActive: svc.isActive,
    });
    setError('');
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    try {
      if (editing) {
        await api.put(`/services/${editing._id}`, form);
      } else {
        await api.post('/services', form);
      }
      setModalOpen(false);
      await loadServices();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save service');
    }
  };

  const handleToggleActive = async (svc) => {
    await api.put(`/services/${svc._id}`, { isActive: !svc.isActive });
    await loadServices();
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this service from the catalog?')) return;
    await api.delete(`/services/${id}`);
    await loadServices();
  };

  const filtered =
    categoryFilter === 'All' ? services : services.filter((s) => s.category === categoryFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Service Catalog</h1>
          <p className="text-sm text-slate-400">
            Transparent standard service packages, durations, and pricing.
          </p>
        </div>
        {isAdmin && (
          <button type="button" onClick={openCreate} className="btn-primary text-xs">
            <Plus className="w-4 h-4" /> Add Service
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {['All', ...CATEGORIES].map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
              categoryFilter === cat
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-sm text-slate-400">Loading service catalog...</p>
      ) : filtered.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-400">No services found in this category.</div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((svc) => (
            <div
              key={svc._id}
              className={`card p-5 flex flex-col justify-between ${!svc.isActive ? 'opacity-60' : ''}`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-800 text-amber-300 border border-slate-700">
                    {svc.category}
                  </span>
                  {!svc.isActive && (
                    <span className="text-[11px] px-2 py-0.5 rounded bg-red-500/15 text-red-300">
                      Inactive
                    </span>
                  )}
                </div>
                <h3 className="text-base font-semibold text-white mt-3 flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-amber-400 shrink-0" />
                  {svc.name}
                </h3>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">{svc.description}</p>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-800">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-lg font-bold text-white">{formatCurrency(svc.price)}</span>
                  <span className="text-xs text-slate-400 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> {svc.estimatedDurationMinutes} mins
                  </span>
                </div>

                {isAdmin ? (
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => openEdit(svc)} className="btn-secondary text-xs flex-1">
                      <Edit2 className="w-3.5 h-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(svc)}
                      className="btn-secondary text-xs"
                    >
                      {svc.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(svc._id)}
                      className="btn-danger text-xs"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate('/bookings', { state: { preselectedServiceId: svc._id } })}
                    className="btn-primary w-full text-xs"
                  >
                    Book This Service
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Service' : 'Add New Service'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {error && (
            <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300">
              {error}
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Service Name</label>
            <input
              type="text"
              required
              className="input-field"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="sm:col-span-1">
              <label className="block text-xs font-medium text-slate-300 mb-1">Category</label>
              <select
                className="input-field"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Price (INR)</label>
              <input
                type="number"
                required
                min={0}
                className="input-field"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Duration (mins)</label>
              <input
                type="number"
                required
                min={15}
                className="input-field"
                value={form.estimatedDurationMinutes}
                onChange={(e) => setForm({ ...form, estimatedDurationMinutes: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
            <textarea
              required
              rows={3}
              className="input-field"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              {editing ? 'Save Changes' : 'Create Service'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
