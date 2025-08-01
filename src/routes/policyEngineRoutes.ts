import { Router } from 'express';
import { PolicyEngineController } from '../controllers/PolicyEngineController';
import { authMiddleware } from '../middleware/authMiddleware';
import { roleMiddleware } from '../middleware/roleMiddleware';

const router = Router();
const policyEngineController = new PolicyEngineController();

// Apply authentication middleware to all routes
router.use(authMiddleware);

// Policy Rules Management
router.post('/rules', 
  roleMiddleware(['admin', 'policy_manager']), 
  policyEngineController.createPolicyRule.bind(policyEngineController)
);

router.get('/rules/:organizationId', 
  roleMiddleware(['admin', 'policy_manager', 'manager']), 
  policyEngineController.getPolicyRules.bind(policyEngineController)
);

router.get('/rule/:ruleId', 
  roleMiddleware(['admin', 'policy_manager', 'manager']), 
  policyEngineController.getPolicyRule.bind(policyEngineController)
);

router.put('/rule/:ruleId', 
  roleMiddleware(['admin', 'policy_manager']), 
  policyEngineController.updatePolicyRule.bind(policyEngineController)
);

router.delete('/rule/:ruleId', 
  roleMiddleware(['admin', 'policy_manager']), 
  policyEngineController.deletePolicyRule.bind(policyEngineController)
);

// Policy Templates
router.get('/templates', 
  roleMiddleware(['admin', 'policy_manager']), 
  policyEngineController.getPolicyTemplates.bind(policyEngineController)
);

router.get('/template/:templateId', 
  roleMiddleware(['admin', 'policy_manager']), 
  policyEngineController.getPolicyTemplate.bind(policyEngineController)
);

// Policy Configuration
router.post('/configuration/from-template', 
  roleMiddleware(['admin', 'policy_manager']), 
  policyEngineController.createConfigurationFromTemplate.bind(policyEngineController)
);

router.get('/configuration/:organizationId', 
  roleMiddleware(['admin', 'policy_manager', 'manager']), 
  policyEngineController.getPolicyConfiguration.bind(policyEngineController)
);

router.put('/configuration/:organizationId', 
  roleMiddleware(['admin', 'policy_manager']), 
  policyEngineController.updatePolicyConfiguration.bind(policyEngineController)
);

// Policy Exemptions
router.post('/exemptions', 
  roleMiddleware(['admin', 'policy_manager', 'manager']), 
  policyEngineController.createPolicyExemption.bind(policyEngineController)
);

// Testing and Validation
router.post('/test', 
  roleMiddleware(['admin', 'policy_manager']), 
  policyEngineController.testPolicyRules.bind(policyEngineController)
);

export { router as policyEngineRoutes };