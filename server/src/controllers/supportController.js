const SupportTicket = require('../models/SupportTicket');
const ChatMessage = require('../models/ChatMessage');
const Booking = require('../models/Booking');
const Vehicle = require('../models/Vehicle');
const { generateRef } = require('../utils/codeGenerator');

function canAccessTicket(user, ticket) {
  if (user.role === 'admin' || user.role === 'support') return true;
  if (user.role === 'customer') {
    const customerId = ticket.customer?._id || ticket.customer;
    return customerId.toString() === user._id.toString();
  }
  return false;
}

async function listTickets(req, res, next) {
  try {
    const filter = {};
    if (req.user.role === 'customer') {
      filter.customer = req.user._id;
    }
    if (req.query.status) filter.status = req.query.status;
    if (req.query.priority) filter.priority = req.query.priority;

    const tickets = await SupportTicket.find(filter)
      .populate('customer', 'name email phone')
      .populate('assignedAgent', 'name email')
      .populate('relatedVehicle', 'registrationNumber make model')
      .populate('relatedBooking', 'bookingNumber status preferredDate')
      .sort({ createdAt: -1 })
      .lean();

    if (['admin', 'support'].includes(req.user.role) && tickets.length > 0) {
      const ticketIds = tickets.map((t) => t._id);
      const internalCounts = await ChatMessage.aggregate([
        { $match: { ticket: { $in: ticketIds }, isInternal: true } },
        { $group: { _id: '$ticket', count: { $sum: 1 } } },
      ]);
      const countMap = new Map(internalCounts.map((c) => [String(c._id), c.count]));
      tickets.forEach((t) => {
        t.internalMessageCount = countMap.get(String(t._id)) || 0;
      });
    }

    return res.json({ tickets });
  } catch (error) {
    next(error);
  }
}

async function createTicket(req, res, next) {
  try {
    const { subject, category, description, relatedVehicleId, relatedBookingId, priority } = req.body;
    if (!subject || !description) {
      return res.status(400).json({ message: 'Subject and description are required' });
    }

    if (relatedVehicleId) {
      const vehicle = await Vehicle.findById(relatedVehicleId);
      if (!vehicle || (req.user.role === 'customer' && vehicle.owner.toString() !== req.user._id.toString())) {
        return res.status(403).json({ message: 'Invalid related vehicle' });
      }
    }

    if (relatedBookingId) {
      const booking = await Booking.findById(relatedBookingId);
      if (!booking || (req.user.role === 'customer' && booking.customer.toString() !== req.user._id.toString())) {
        return res.status(403).json({ message: 'Invalid related booking' });
      }
    }

    const ticket = await SupportTicket.create({
      ticketNumber: generateRef('TKT'),
      customer: req.user._id,
      subject: String(subject).trim(),
      category: category || 'General',
      description: String(description).trim(),
      relatedVehicle: relatedVehicleId || null,
      relatedBooking: relatedBookingId || null,
      priority: ['Low', 'Medium', 'High', 'Urgent'].includes(priority) ? priority : 'Medium',
      status: 'Open',
    });

    // Seed initial message in chat from description
    await ChatMessage.create({
      ticket: ticket._id,
      sender: req.user._id,
      senderRole: req.user.role === 'customer' ? 'customer' : req.user.role,
      isInternal: false,
      message: ticket.description,
    });

    const populated = await SupportTicket.findById(ticket._id)
      .populate('customer', 'name email phone')
      .populate('relatedVehicle', 'registrationNumber make model')
      .populate('relatedBooking', 'bookingNumber status');

    return res.status(201).json({ message: 'Support ticket created', ticket: populated });
  } catch (error) {
    next(error);
  }
}

async function getTicketDetails(req, res, next) {
  try {
    const ticket = await SupportTicket.findById(req.params.id)
      .populate('customer', 'name email phone address')
      .populate('assignedAgent', 'name email')
      .populate('relatedVehicle', 'registrationNumber make model year odometerReading')
      .populate('relatedBooking', 'bookingNumber status preferredDate timeSlot services');

    if (!ticket) return res.status(404).json({ message: 'Support ticket not found' });
    if (!canAccessTicket(req.user, ticket)) {
      return res.status(403).json({ message: 'Access denied to this support ticket' });
    }

    const msgFilter = { ticket: ticket._id };
    if (req.user.role === 'customer') {
      msgFilter.isInternal = { $ne: true };
    }

    const messages = await ChatMessage.find(msgFilter)
      .populate('sender', 'name role')
      .sort({ createdAt: 1 });

    return res.json({ ticket, messages });
  } catch (error) {
    next(error);
  }
}

async function updateTicket(req, res, next) {
  try {
    const ticket = await SupportTicket.findById(req.params.id);
    if (!ticket) return res.status(404).json({ message: 'Support ticket not found' });

    const { status, priority, category, resolutionNotes, assignToSelf } = req.body;

    if (status && ['Open', 'In Progress', 'Resolved', 'Closed'].includes(status)) {
      ticket.status = status;
      if (status === 'Resolved' && !ticket.resolvedAt) ticket.resolvedAt = new Date();
      if (status === 'Closed' && !ticket.closedAt) ticket.closedAt = new Date();
    }
    if (priority && ['Low', 'Medium', 'High', 'Urgent'].includes(priority)) {
      ticket.priority = priority;
    }
    if (category) ticket.category = category;
    if (resolutionNotes !== undefined) ticket.resolutionNotes = String(resolutionNotes).trim();
    if (assignToSelf) ticket.assignedAgent = req.user._id;
    else if (!ticket.assignedAgent && req.user.role === 'support') ticket.assignedAgent = req.user._id;

    await ticket.save();
    const populated = await SupportTicket.findById(ticket._id)
      .populate('customer', 'name email phone')
      .populate('assignedAgent', 'name email')
      .populate('relatedVehicle', 'registrationNumber make model')
      .populate('relatedBooking', 'bookingNumber status');

    const io = req.app.get('io');
    if (io) {
      io.to(`ticket:${ticket._id}`).emit('ticket:updated', populated);
    }

    return res.json({ message: 'Ticket updated', ticket: populated });
  } catch (error) {
    next(error);
  }
}

async function postTicketMessage(req, res, next) {
  try {
    const ticket = await SupportTicket.findById(req.params.id);
    if (!ticket) return res.status(404).json({ message: 'Ticket not found' });
    if (!canAccessTicket(req.user, ticket)) {
      return res.status(403).json({ message: 'Access denied to this chat' });
    }

    const text = String(req.body.message || '').trim();
    if (!text) return res.status(400).json({ message: 'Message cannot be empty' });

    if (ticket.status === 'Closed') {
      return res.status(400).json({ message: 'Cannot send messages on a closed ticket' });
    }

    const isStaff = ['support', 'admin'].includes(req.user.role);
    const isInternal = isStaff && Boolean(req.body.isInternal);

    const msg = await ChatMessage.create({
      ticket: ticket._id,
      sender: req.user._id,
      senderRole: req.user.role,
      isInternal,
      message: text,
    });

    if (isStaff && ticket.status === 'Open') {
      ticket.status = 'In Progress';
      if (!ticket.assignedAgent && req.user.role === 'support') {
        ticket.assignedAgent = req.user._id;
      }
      await ticket.save();
    }

    const populatedMsg = await ChatMessage.findById(msg._id).populate('sender', 'name role');

    const io = req.app.get('io');
    if (io) {
      const targetRoom = isInternal ? `ticket:${ticket._id}:staff` : `ticket:${ticket._id}`;
      io.to(targetRoom).emit('chat:message', populatedMsg);
    }

    return res.status(201).json({ message: populatedMsg });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  canAccessTicket,
  listTickets,
  createTicket,
  getTicketDetails,
  updateTicket,
  postTicketMessage,
};