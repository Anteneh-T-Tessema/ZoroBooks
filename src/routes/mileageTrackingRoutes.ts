import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { MileageTrackingController } from '../controllers/MileageTrackingController';

export function createMileageTrackingRoutes(em: EntityManager): Router {
  const router = Router();
  const controller = new MileageTrackingController(em);

  // Trip management
  router.post('/trips/start', 
    controller.startTrip.bind(controller)
  );

  router.patch('/trips/:tripId/update', 
    controller.updateTrip.bind(controller)
  );

  router.patch('/trips/:tripId/end', 
    controller.endTrip.bind(controller)
  );

  router.patch('/trips/:tripId/cancel', 
    controller.cancelTrip.bind(controller)
  );

  // Manual trip creation
  router.post('/trips/manual', 
    controller.createManualTrip.bind(controller)
  );

  // Trip retrieval
  router.get('/trips', 
    controller.getTrips.bind(controller)
  );

  router.get('/trips/active', 
    controller.getActiveTrip.bind(controller)
  );

  router.get('/trips/:tripId', 
    controller.getTripById.bind(controller)
  );

  // Analytics and reporting
  router.get('/analytics', 
    controller.getMileageAnalytics.bind(controller)
  );

  // Export functionality
  router.get('/export', 
    controller.exportTrips.bind(controller)
  );

  return router;
}