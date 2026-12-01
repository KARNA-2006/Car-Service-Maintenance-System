const express = require('express');
const vehicleController = require('../controllers/vehicleController');
const { authenticate, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', vehicleController.listVehicles);
router.post('/', authorizeRoles('customer', 'admin'), vehicleController.createVehicle);
router.put('/:id', authorizeRoles('customer', 'admin'), vehicleController.updateVehicle);
router.delete('/:id', authorizeRoles('customer', 'admin'), vehicleController.deleteVehicle);
router.get('/:id/passport', vehicleController.getVehiclePassport);
router.post(
  '/:id/passport/records',
  authorizeRoles('admin', 'mechanic'),
  vehicleController.addManualMaintenanceRecord
);

module.exports = router;