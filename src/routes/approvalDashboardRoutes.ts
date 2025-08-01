import { Router } from 'express';
import { ApprovalDashboardController } from '../controllers/ApprovalDashboardController';
import { authMiddleware } from '../middleware/authMiddleware';
import { roleMiddleware } from '../middleware/roleMiddleware';

const router = Router();
const approvalDashboardController = new ApprovalDashboardController();

// Apply authentication middleware to all routes
router.use(authMiddleware);

// Dashboard metrics and overview
router.get('/metrics', 
  roleMiddleware(['manager', 'admin']), 
  approvalDashboardController.getDashboardMetrics.bind(approvalDashboardController)
);

router.get('/quick-stats', 
  roleMiddleware(['manager', 'admin']), 
  approvalDashboardController.getQuickStats.bind(approvalDashboardController)
);

// Approval queue management
router.get('/queue', 
  roleMiddleware(['manager', 'admin']), 
  approvalDashboardController.getApprovalQueue.bind(approvalDashboardController)
);

router.get('/queue/mobile', 
  roleMiddleware(['manager', 'admin']), 
  approvalDashboardController.getMobileApprovalSummary.bind(approvalDashboardController)
);

// Bulk operations
router.post('/bulk-approve', 
  roleMiddleware(['manager', 'admin']), 
  approvalDashboardController.getBulkActionSummary.bind(approvalDashboardController)
);

router.post('/bulk-reject', 
  roleMiddleware(['manager', 'admin']), 
  approvalDashboardController.getBulkActionSummary.bind(approvalDashboardController)
);

// History and audit
router.get('/history', 
  roleMiddleware(['manager', 'admin']), 
  approvalDashboardController.getApprovalHistory.bind(approvalDashboardController)
);

// Analytics and trends
router.get('/trends', 
  roleMiddleware(['manager', 'admin']), 
  approvalDashboardController.getTrends.bind(approvalDashboardController)
);

router.get('/alerts', 
  roleMiddleware(['manager', 'admin']), 
  approvalDashboardController.getAlerts.bind(approvalDashboardController)
);

router.get('/workload', 
  roleMiddleware(['manager', 'admin']), 
  approvalDashboardController.getWorkloadAnalysis.bind(approvalDashboardController)
);

export { router as approvalDashboardRoutes };