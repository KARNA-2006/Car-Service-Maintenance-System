const express = require('express');
const { protect, authorize } = require('../middleware/auth');
const { inspectionUpload } = require('../middleware/upload');
const {
  getInspectionByJobCard,
  upsertInspection,
  uploadInspectionImage,
  deleteInspectionImage,
} = require('../controllers/inspectionController');

const router = express.Router();

router.use(protect);

router.get('/job-card/:jobCardId', getInspectionByJobCard);
router.put('/job-card/:jobCardId', authorize('mechanic'), upsertInspection);
router.post(
  '/job-card/:jobCardId/images',
  authorize('mechanic'),
  inspectionUpload.single('image'),
  uploadInspectionImage
);
router.delete(
  '/job-card/:jobCardId/images/:imageIndex',
  authorize('mechanic'),
  deleteInspectionImage
);

module.exports = router;