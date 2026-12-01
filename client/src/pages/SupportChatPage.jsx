import { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import { MessageSquare, Plus, Send, Circle, Lock, Mail } from 'lucide-react';
import api, { formatDateTime } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';

function resolveSocketUrl() {
  if (import.meta.env.VITE_SOCKET_URL) return import.meta.env.VITE_SOCKET_URL;
  const apiUrl = import.meta.env.VITE_API_URL;
  if (apiUrl && /^https?:\/\//i.test(apiUrl)) {
    return apiUrl.replace(/\/api\/?$/, '');
  }
  return window.location.port === '5173' ? 'http://localhost:5000' : window.location.origin;
}

export default function SupportChatPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isStaff = user?.role === 'support' || user?.role === 'admin';

  const [tickets, setTickets] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [ticketDetail, setTicketDetail] = useState(null);
  const [messages, setMessages] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [chatText, setChatText] = useState('');
  const [isInternalMode, setIsInternalMode] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);
  const [redirectingNotice, setRedirectingNotice] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTicket, setNewTicket] = useState({
    subject: '',
    category: 'General',
    priority: 'Medium',
    description: '',
    relatedVehicleId: '',
    relatedBookingId: '',
  });
  const [error, setError] = useState('');

  const socketRef = useRef(null);
  const selectedIdRef = useRef(null);
  const prevStatusRef = useRef(null);
  const redirectTimerRef = useRef(null);
  const chatEndRef = useRef(null);

  useEffect(() => {
    selectedIdRef.current = selectedId;
    prevStatusRef.current = null;
    setRedirectingNotice(false);
    if (redirectTimerRef.current) {
      clearTimeout(redirectTimerRef.current);
      redirectTimerRef.current = null;
    }
  }, [selectedId]);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const handleCustomerTicketCloseRedirect = (ticket) => {
    if (user?.role !== 'customer' || !ticket) return;
    const prevStatus = prevStatusRef.current;
    if (prevStatus && prevStatus !== 'Closed' && ticket.status === 'Closed' && !redirectTimerRef.current) {
      setRedirectingNotice(true);
      redirectTimerRef.current = setTimeout(() => {
        navigate('/feedback', {
          state: {
            fromSupportTicket: true,
            ticketId: ticket._id,
            ticketNumber: ticket.ticketNumber,
            bookingId: ticket.relatedBooking?._id || ticket.relatedBooking || '',
            vehicleId: ticket.relatedVehicle?._id || ticket.relatedVehicle || '',
          },
        });
      }, 3000);
    }
    prevStatusRef.current = ticket.status;
  };

  const appendUniqueMessage = (incoming) => {
    if (!incoming) return;
    const msgTicketId = String(incoming.ticket?._id || incoming.ticket || '');
    if (msgTicketId && selectedIdRef.current && msgTicketId !== String(selectedIdRef.current)) {
      return;
    }
    setMessages((prev) => {
      if (incoming._id && prev.some((m) => String(m._id) === String(incoming._id))) {
        return prev;
      }
      return [...prev, incoming];
    });
  };

  const loadTickets = async (preserveId) => {
    try {
      const reqs = [api.get('/support/tickets')];
      if (user.role === 'customer') {
        reqs.push(api.get('/vehicles'), api.get('/bookings'));
      }
      const [tRes, vRes, bRes] = await Promise.all(reqs);
      const list = tRes.data.tickets || [];
      setTickets(list);
      if (vRes) setVehicles(vRes.data.vehicles || []);
      if (bRes) setBookings(bRes.data.bookings || []);
      const target = preserveId || selectedId || list[0]?._id;
      if (target) setSelectedId(target);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load tickets');
    }
  };

  const loadTicketDetail = async (id, silent = false) => {
    if (!id) return;
    try {
      const res = await api.get(`/support/tickets/${id}`);
      const fetchedTicket = res.data.ticket;
      setTicketDetail(fetchedTicket);
      setMessages(res.data.messages || []);
      handleCustomerTicketCloseRedirect(fetchedTicket);
    } catch (err) {
      if (!silent) {
        setError(err.response?.data?.message || 'Failed to load ticket conversation');
      }
    }
  };

  useEffect(() => {
    loadTickets();
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('csms_token');
    if (!token) return;

    const socket = io(resolveSocketUrl(), {
      auth: { token },
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', () => {
      setSocketConnected(true);
      if (selectedIdRef.current) {
        socket.emit('ticket:join', selectedIdRef.current);
      }
    });

    socket.on('disconnect', () => setSocketConnected(false));

    socket.on('chat:message', (msg) => {
      appendUniqueMessage(msg);
    });

    socket.on('ticket:updated', (updatedTicket) => {
      if (!updatedTicket?._id) return;
      setTickets((prev) =>
        prev.map((t) => (String(t._id) === String(updatedTicket._id) ? { ...t, ...updatedTicket } : t))
      );
      if (String(updatedTicket._id) === String(selectedIdRef.current)) {
        setTicketDetail(updatedTicket);
        handleCustomerTicketCloseRedirect(updatedTicket);
      }
    });

    socketRef.current = socket;
    return () => {
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    loadTicketDetail(selectedId);
    const socket = socketRef.current;
    if (socket && socket.connected) {
      socket.emit('ticket:join', selectedId);
    }
    return () => {
      if (socket && selectedId) {
        socket.emit('ticket:leave', selectedId);
      }
    };
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId || socketConnected) return;
    const timer = setInterval(() => {
      loadTicketDetail(selectedId, true);
    }, 3000);
    return () => clearInterval(timer);
  }, [selectedId, socketConnected]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleCreateTicket = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await api.post('/support/tickets', newTicket);
      setCreateOpen(false);
      setNewTicket({
        subject: '',
        category: 'General',
        priority: 'Medium',
        description: '',
        relatedVehicleId: '',
        relatedBookingId: '',
      });
      await loadTickets(res.data.ticket._id);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create ticket');
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    const text = chatText.trim();
    if (!text || !selectedId) return;

    const internalFlag = isStaff && isInternalMode;
    setChatText('');
    const socket = socketRef.current;

    if (socket && socketConnected) {
      socket.emit(
        'chat:send',
        { ticketId: selectedId, message: text, isInternal: internalFlag },
        async (ack) => {
          if (ack?.ok) {
            if (ack.message) {
              appendUniqueMessage(ack.message);
            } else {
              await loadTicketDetail(selectedId, true);
            }
          } else {
            const res = await api.post(`/support/tickets/${selectedId}/messages`, {
              message: text,
              isInternal: internalFlag,
            });
            appendUniqueMessage(res.data.message);
          }
        }
      );
    } else {
      try {
        const res = await api.post(`/support/tickets/${selectedId}/messages`, {
          message: text,
          isInternal: internalFlag,
        });
        appendUniqueMessage(res.data.message);
      } catch (err) {
        setError(err.response?.data?.message || 'Failed to send message');
      }
    }
  };

  const handleUpdateTicket = async (updates) => {
    try {
      const res = await api.patch(`/support/tickets/${selectedId}`, updates);
      setTicketDetail(res.data.ticket);
      await loadTickets(selectedId);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update ticket');
    }
  };

  const handleQuickInvoicePing = () => {
    if (!ticketDetail) return;
    const bookingRef = ticketDetail.relatedBooking?.bookingNumber
      ? ` for Booking ${ticketDetail.relatedBooking.bookingNumber}`
      : '';
    const custInfo = ticketDetail.customer
      ? ` (${ticketDetail.customer.name} — ${ticketDetail.customer.email})`
      : '';
    setIsInternalMode(true);
    setChatText(
      `Admin: Please re-send the invoice email${bookingRef} to customer${custInfo}.`
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Customer Support & Live Chat</h1>
          <p className="text-sm text-slate-400 flex items-center gap-2">
            Real-time Socket.IO support messaging
            <span className="inline-flex items-center gap-1 text-xs">
              <Circle
                className={`w-2.5 h-2.5 fill-current ${socketConnected ? 'text-emerald-400' : 'text-amber-400'
                  }`}
              />
              {socketConnected ? 'Live Connected' : 'Auto-Sync Active'}
            </span>
          </p>
        </div>
        {user.role === 'customer' && (
          <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary text-xs">
            <Plus className="w-4 h-4" /> New Support Ticket
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {redirectingNotice && (
        <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-3 text-sm text-emerald-300">
          This ticket has been closed. Redirecting you to the feedback page in a moment...
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-5">
        {/* Tickets List */}
        <div className="lg:col-span-4 space-y-2.5">
          {tickets.length === 0 ? (
            <div className="card p-6 text-center text-sm text-slate-400">No support tickets found.</div>
          ) : (
            tickets.map((t) => (
              <button
                key={t._id}
                type="button"
                onClick={() => setSelectedId(t._id)}
                className={`w-full text-left p-4 rounded-xl border transition ${selectedId === t._id
                    ? 'bg-slate-900 border-amber-500/60'
                    : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                  }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-amber-400">{t.ticketNumber}</span>
                  <StatusBadge status={t.status} />
                </div>
                <p className="text-sm font-semibold text-white mt-1.5 line-clamp-1">{t.subject}</p>
                <div className="flex items-center justify-between mt-1.5 text-xs text-slate-400">
                  <span>{t.customer?.name}</span>
                  <div className="flex items-center gap-1.5">
                    {isStaff && t.internalMessageCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 text-[10px] font-medium">
                        <Lock className="w-2.5 h-2.5" /> {t.internalMessageCount}
                      </span>
                    )}
                    <StatusBadge status={t.priority} />
                  </div>
                </div>
              </button>
            ))
          )}
        </div>

        {/* Ticket Conversation Panel */}
        <div className="lg:col-span-8">
          {ticketDetail ? (
            <div className="card flex flex-col h-[610px]">
              <div className="p-4 border-b border-slate-800 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-amber-400">{ticketDetail.ticketNumber}</span>
                      <StatusBadge status={ticketDetail.status} />
                      <StatusBadge status={ticketDetail.priority} />
                    </div>
                    <h2 className="text-base font-bold text-white mt-1">{ticketDetail.subject}</h2>
                    <p className="text-xs text-slate-400">
                      {ticketDetail.category} • Customer: {ticketDetail.customer?.name}
                      {ticketDetail.customer?.email && ` (${ticketDetail.customer.email})`}
                      {ticketDetail.relatedVehicle &&
                        ` • Vehicle: ${ticketDetail.relatedVehicle.registrationNumber}`}
                      {ticketDetail.relatedBooking &&
                        ` • Booking: ${ticketDetail.relatedBooking.bookingNumber}`}
                    </p>
                  </div>

                  {isStaff && (
                    <div className="flex flex-wrap gap-2">
                      {user.role === 'support' && ticketDetail.status !== 'Closed' && (
                        <button
                          type="button"
                          onClick={handleQuickInvoicePing}
                          className="btn-secondary text-xs py-1"
                          title="Ask Admin internally to re-mail invoice"
                        >
                          <Mail className="w-3.5 h-3.5 text-indigo-400" /> Ping Admin: Re-mail Invoice
                        </button>
                      )}
                      <select
                        className="input-field text-xs py-1 w-32"
                        value={ticketDetail.status}
                        onChange={(e) => handleUpdateTicket({ status: e.target.value })}
                      >
                        {['Open', 'In Progress', 'Resolved', 'Closed'].map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                      <select
                        className="input-field text-xs py-1 w-28"
                        value={ticketDetail.priority}
                        onChange={(e) => handleUpdateTicket({ priority: e.target.value })}
                      >
                        {['Low', 'Medium', 'High', 'Urgent'].map((pr) => (
                          <option key={pr} value={pr}>
                            {pr}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-950/40">
                {messages.map((msg) => {
                  const isOwn = String(msg.sender?._id || msg.sender) === String(user._id);
                  const isInternal = Boolean(msg.isInternal);

                  return (
                    <div key={msg._id} className={`flex ${isOwn ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[78%] rounded-xl px-3.5 py-2.5 text-xs ${isInternal
                            ? 'bg-indigo-950/90 text-indigo-100 border border-indigo-500/50'
                            : isOwn
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-slate-800 text-slate-100 border border-slate-700'
                          }`}
                      >
                        {isInternal && (
                          <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-indigo-300 mb-1">
                            <Lock className="w-3 h-3" /> Internal Staff Chat (Hidden from Customer)
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-3 mb-1 opacity-75 text-[10px]">
                          <span className="font-semibold">
                            {msg.sender?.name || 'User'} ({msg.senderRole})
                          </span>
                          <span>{formatDateTime(msg.createdAt)}</span>
                        </div>
                        <p className="whitespace-pre-wrap leading-relaxed">{msg.message}</p>
                      </div>
                    </div>
                  );
                })}
                <div ref={chatEndRef} />
              </div>

              {/* Staff Channel Mode Toggle (Customer Reply vs Admin-Support Internal Chat) */}
              {isStaff && ticketDetail.status !== 'Closed' && (
                <div className="px-3 pt-2.5 flex items-center justify-between gap-2 border-t border-slate-800 bg-slate-900/60">
                  <div className="inline-flex rounded-lg bg-slate-950 p-0.5 border border-slate-800">
                    <button
                      type="button"
                      onClick={() => setIsInternalMode(false)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition ${!isInternalMode
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-400 hover:text-slate-200'
                        }`}
                    >
                      Reply to Customer
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsInternalMode(true)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition ${isInternalMode
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                        }`}
                    >
                      <Lock className="w-3 h-3" /> Internal Admin ↔ Support Chat
                    </button>
                  </div>
                  <span className="text-[11px] text-slate-400 hidden sm:inline">
                    {isInternalMode
                      ? 'Only Admin & Support can see this message'
                      : 'Visible to the customer'}
                  </span>
                </div>
              )}

              {/* Send box */}
              <form
                onSubmit={handleSendMessage}
                className={`p-3 flex gap-2 ${!isStaff || ticketDetail.status === 'Closed' ? 'border-t border-slate-800' : ''
                  }`}
              >
                <input
                  type="text"
                  disabled={ticketDetail.status === 'Closed'}
                  placeholder={
                    ticketDetail.status === 'Closed'
                      ? 'This ticket is closed.'
                      : isStaff && isInternalMode
                        ? 'Message Admin / Support privately (e.g., request invoice re-mail)...'
                        : 'Type your message...'
                  }
                  className={`input-field text-xs ${isStaff && isInternalMode ? 'border-indigo-500/50 focus:border-indigo-400' : ''
                    }`}
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                />
                <button
                  type="submit"
                  disabled={ticketDetail.status === 'Closed' || !chatText.trim()}
                  className={`text-xs shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-semibold transition ${isStaff && isInternalMode
                      ? 'bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50'
                      : 'btn-primary'
                    }`}
                >
                  <Send className="w-3.5 h-3.5" />
                  {isStaff && isInternalMode ? 'Send Internal' : 'Send'}
                </button>
              </form>
            </div>
          ) : (
            <div className="card p-12 text-center text-sm text-slate-400">
              <MessageSquare className="w-8 h-8 mx-auto mb-2 text-slate-600" />
              Select a ticket to view the live conversation.
            </div>
          )}
        </div>
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Support Ticket">
        <form onSubmit={handleCreateTicket} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Subject</label>
            <input
              type="text"
              required
              className="input-field"
              value={newTicket.subject}
              onChange={(e) => setNewTicket({ ...newTicket, subject: e.target.value })}
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Category</label>
              <select
                className="input-field"
                value={newTicket.category}
                onChange={(e) => setNewTicket({ ...newTicket, category: e.target.value })}
              >
                {['General', 'Booking', 'Billing & Invoice', 'Service Quality', 'Technical / App', 'Rewards & Offers'].map(
                  (c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  )
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Priority</label>
              <select
                className="input-field"
                value={newTicket.priority}
                onChange={(e) => setNewTicket({ ...newTicket, priority: e.target.value })}
              >
                {['Low', 'Medium', 'High', 'Urgent'].map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Related Vehicle (optional)</label>
              <select
                className="input-field"
                value={newTicket.relatedVehicleId}
                onChange={(e) => setNewTicket({ ...newTicket, relatedVehicleId: e.target.value })}
              >
                <option value="">None</option>
                {vehicles.map((v) => (
                  <option key={v._id} value={v._id}>
                    {v.registrationNumber} — {v.make} {v.model}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Related Booking (optional)</label>
              <select
                className="input-field"
                value={newTicket.relatedBookingId}
                onChange={(e) => setNewTicket({ ...newTicket, relatedBookingId: e.target.value })}
              >
                <option value="">None</option>
                {bookings.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.bookingNumber} ({b.status})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
            <textarea
              rows={3}
              required
              className="input-field"
              value={newTicket.description}
              onChange={(e) => setNewTicket({ ...newTicket, description: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Submit Ticket
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}