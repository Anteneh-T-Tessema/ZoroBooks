import { Router } from 'express';
import { RealTimePolicyValidationController } from '../controllers/RealTimePolicyValidationController';
import { authMiddleware } from '../middleware/authMiddleware';
import { roleMiddleware } from '../middleware/roleMiddleware';

const router = Router();
const validationController = new RealTimePolicyValidationController();

// Apply authentication middleware to all routes
router.use(authMiddleware);

// Real-time validation endpoints
router.post('/validate', 
  roleMiddleware(['employee', 'manager', 'admin']), 
  validationController.validateExpense.bind(validationController)
);

router.post('/preview', 
  roleMiddleware(['employee', 'manager', 'admin']), 
  validationController.getValidationPreview.bind(validationController)
);

router.post('/batch-validate', 
  roleMiddleware(['manager', 'admin']), 
  validationController.batchValidateExpenses.bind(validationController)
);

// Policy exception management
router.post('/exceptions', 
  roleMiddleware(['employee', 'manager', 'admin']), 
  validationController.requestPolicyException.bind(validationController)
);

router.put('/exceptions/:exceptionId', 
  roleMiddleware(['manager', 'admin']), 
  validationController.processPolicyException.bind(validationController)
);

// Compliance and statistics
router.get('/compliance-score', 
  roleMiddleware(['employee', 'manager', 'admin']), 
  validationController.getComplianceScore.bind(validationController)
);

router.get('/statistics', 
  roleMiddleware(['manager', 'admin']), 
  validationController.getValidationStatistics.bind(validationController)
);

export { router as realTimePolicyValidationRoutes };