const mongoose = require('mongoose');

const feedbackSchema = new mongoose.Schema(
  {
    feedbackType: {
      type: String,
      enum: ['service', 'support'],
      default: 'service',
      required: true,
      index: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      default: null,
    },
    supportTicket: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SupportTicket',
      default: null,
    },
    jobCard: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'JobCard',
      default: null,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    vehicle: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vehicle',
      default: null,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    serviceQuality: {
      type: String,
      enum: ['Excellent', 'Good', 'Average', 'Needs Improvement'],
      default: 'Good',
    },
    review: {
      type: String,
      required: [true, 'Written feedback is required'],
      trim: true,
      minlength: 5,
      maxlength: 1000,
    },
  },
  { timestamps: true }
);

feedbackSchema.index(
  { booking: 1 },
  { unique: true, partialFilterExpression: { booking: { $type: 'objectId' } } }
);
feedbackSchema.index(
  { supportTicket: 1 },
  { unique: true, partialFilterExpression: { supportTicket: { $type: 'objectId' } } }
);

const Feedback = mongoose.model('Feedback', feedbackSchema);

// Auto-drop legacy non-partial booking_1 index if present
Feedback.collection
  .indexes()
  .then(async (indexes) => {
    const legacy = indexes.find((idx) => idx.name === 'booking_1' && !idx.partialFilterExpression);
    if (legacy) {
      await Feedback.collection.dropIndex('booking_1');
      await Feedback.syncIndexes();
    }
  })
  .catch(() => { });

module.exports = Feedback;