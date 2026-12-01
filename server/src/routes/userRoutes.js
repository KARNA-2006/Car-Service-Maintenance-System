const express = require('express');
const userController = require('../controllers/userController');
const { authenticate, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/mechanics', authorizeRoles('admin'), userController.listMechanics);
router.get('/', authorizeRoles('admin'), userController.listUsers);
router.post('/staff', authorizeRoles('admin'), userController.createStaffUser);
router.patch('/:id', authorizeRoles('admin'), userController.updateUser);

module.exports = router;
