const Feedback = require('../models/Feedback');
const Booking = require('../models/Booking');
const JobCard = require('../models/JobCard');
const SupportTicket = require('../models/SupportTicket');

async function listFeedback(req, res, next) {
  try {
    const filter = {};
    if (req.user.role === 'customer') {
      filter.customer = req.user._id;
    } else if (req.user.role === 'support') {
      filter.feedbackType = 'support';
    } else if (req.user.role === 'admin') {
      filter.feedbackType = 'service';
    } else {
      return res.status(403).json({ message: 'Access denied to feedback' });
    }

    const feedbacks = await Feedback.find(filter)
      .populate('customer', 'name email')
      .populate('vehicle', 'registrationNumber make model')
      .populate('booking', 'bookingNumber preferredDate deliveredAt')
      .populate('supportTicket', 'ticketNumber subject category')
      .sort({ createdAt: -1 });

    const totalReviews = feedbacks.length;
    const averageRating =
      totalReviews > 0
        ? Math.round((feedbacks.reduce((sum, f) => sum + f.rating, 0) / totalReviews) * 10) / 10
        : 0;

    return res.json({
      feedbacks,
      stats: {
        totalReviews,
        averageRating,
      },
    });
  } catch (error) {
    next(error);
  }
}

async function submitFeedback(req, res, next) {
  try {
    const { feedbackType = 'service', bookingId, ticketId, rating, serviceQuality, review } = req.body;
    if (!rating || !review) {
      return res.status(400).json({ message: 'Rating (1-5) and written review are required' });
    }

    const numericRating = Number(rating);
    if (Number.isNaN(numericRating) || numericRating < 1 || numericRating > 5) {
      return res.status(400).json({ message: 'Rating must be between 1 and 5' });
    }

    const qualityVal = ['Excellent', 'Good', 'Average', 'Needs Improvement'].includes(serviceQuality)
      ? serviceQuality
      : 'Good';

    if (feedbackType === 'support') {
      if (!ticketId) {
        return res.status(400).json({ message: 'Closed support ticket is required for support feedback' });
      }

      const ticket = await SupportTicket.findById(ticketId);
      if (!ticket) return res.status(404).json({ message: 'Support ticket not found' });

      if (ticket.customer.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: 'You can only review your own support tickets' });
      }

      if (ticket.status !== 'Closed') {
        return res.status(400).json({ message: 'Support feedback can only be submitted after the ticket is closed' });
      }

      const existing = await Feedback.findOne({ supportTicket: ticket._id });
      if (existing) {
        return res.status(409).json({ message: 'You have already submitted feedback for this support ticket' });
      }

      const feedback = await Feedback.create({
        feedbackType: 'support',
        supportTicket: ticket._id,
        booking: null,
        vehicle: ticket.relatedVehicle || null,
        customer: req.user._id,
        rating: numericRating,
        serviceQuality: qualityVal,
        review: String(review).trim(),
      });

      const populated = await Feedback.findById(feedback._id)
        .populate('customer', 'name email')
        .populate('vehicle', 'registrationNumber make model')
        .populate('booking', 'bookingNumber preferredDate')
        .populate('supportTicket', 'ticketNumber subject category');

      return res.status(201).json({ message: 'Thank you for your support feedback', feedback: populated });
    }

    // Default: Service feedback for completed/delivered booking
    if (!bookingId) {
      return res.status(400).json({ message: 'Completed service booking is required' });
    }

    const booking = await Booking.findById(bookingId);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });

    if (booking.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'You can only review your own completed services' });
    }

    if (!['Completed', 'Delivered'].includes(booking.status)) {
      return res.status(400).json({ message: 'Feedback can only be submitted after service completion' });
    }

    const existing = await Feedback.findOne({ booking: booking._id });
    if (existing) {
      return res.status(409).json({ message: 'You have already submitted feedback for this service visit' });
    }

    const jobCard = await JobCard.findOne({ booking: booking._id });

    const feedback = await Feedback.create({
      feedbackType: 'service',
      booking: booking._id,
      jobCard: jobCard ? jobCard._id : null,
      customer: req.user._id,
      vehicle: booking.vehicle,
      rating: numericRating,
      serviceQuality: qualityVal,
      review: String(review).trim(),
    });

    const populated = await Feedback.findById(feedback._id)
      .populate('customer', 'name email')
      .populate('vehicle', 'registrationNumber make model')
      .populate('booking', 'bookingNumber preferredDate')
      .populate('supportTicket', 'ticketNumber subject category');

    return res.status(201).json({ message: 'Thank you for your feedback', feedback: populated });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  listFeedback,
  submitFeedback,
};