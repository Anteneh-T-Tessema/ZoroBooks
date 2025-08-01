import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { MileageTrackingService, TripStartRequest, TripUpdateRequest, TripEndRequest } from '../services/MileageTrackingService';

export class MileageTrackingController {
  private mileageService: MileageTrackingService;

  constructor(private em: EntityManager) {
    this.mileageService = new MileageTrackingService(em);
  }

  async startTrip(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const tripRequest: TripStartRequest = {
        ...req.body,
        employeeId: req.body.employeeId || userId
      };

      // Validate required fields
      if (!tripRequest.purpose) {
        res.status(400).json({
          success: false,
          error: 'Trip purpose is required'
        });
        return;
      }

      if (!tripRequest.startLocation?.coordinates) {
        res.status(400).json({
          success: false,
          error: 'Start location coordinates are required'
        });
        return;
      }

      // Validate GPS coordinates
      const { latitude, longitude, accuracy } = tripRequest.startLocation.coordinates;
      if (!this.isValidCoordinate(latitude, longitude)) {
        res.status(400).json({
          success: false,
          error: 'Invalid GPS coordinates'
        });
        return;
      }

      if (accuracy > 100) {
        res.status(400).json({
          success: false,
          error: 'GPS accuracy too low (>100m). Please try again with better signal.'
        });
        return;
      }

      // Convert timestamp if provided as string
      if (typeof tripRequest.startLocation.coordinates.timestamp === 'string') {
        tripRequest.startLocation.coordinates.timestamp = new Date(tripRequest.startLocation.coordinates.timestamp);
      }

      const trip = await this.mileageService.startTrip(tripRequest, organizationId);

      res.status(201).json({
        success: true,
        data: trip
      });

    } catch (error) {
      console.error('Error starting trip:', error);
      
      if (error.message.includes('already has an active trip')) {
        res.status(409).json({
          success: false,
          error: error.message
        });
      } else if (error.message.includes('Invalid') || error.message.includes('required')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to start trip'
        });
      }
    }
  }

  async updateTrip(req: Request, res: Response): Promise<void> {
    try {
      const { tripId } = req.params;
      const { organizationId, userId } = req.user as any;
      const updateRequest: TripUpdateRequest = req.body;

      // Validate required fields
      if (!updateRequest.coordinates) {
        res.status(400).json({
          success: false,
          error: 'GPS coordinates are required'
        });
        return;
      }

      // Validate GPS coordinates
      const { latitude, longitude, accuracy } = updateRequest.coordinates;
      if (!this.isValidCoordinate(latitude, longitude)) {
        res.status(400).json({
          success: false,
          error: 'Invalid GPS coordinates'
        });
        return;
      }

      // Convert timestamp if provided as string
      if (typeof updateRequest.coordinates.timestamp === 'string') {
        updateRequest.coordinates.timestamp = new Date(updateRequest.coordinates.timestamp);
      }

      const trip = await this.mileageService.updateTrip(
        tripId,
        updateRequest,
        organizationId,
        userId
      );

      res.json({
        success: true,
        data: trip
      });

    } catch (error) {
      console.error('Error updating trip:', error);
      
      if (error.message.includes('not found') || error.message.includes('not in progress')) {
        res.status(404).json({
          success: false,
          error: error.message
        });
      } else if (error.message.includes('Invalid')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to update trip'
        });
      }
    }
  }

  async endTrip(req: Request, res: Response): Promise<void> {
    try {
      const { tripId } = req.params;
      const { organizationId, userId } = req.user as any;
      const endRequest: TripEndRequest = req.body;

      // Validate required fields
      if (!endRequest.endLocation?.coordinates) {
        res.status(400).json({
          success: false,
          error: 'End location coordinates are required'
        });
        return;
      }

      // Validate GPS coordinates
      const { latitude, longitude } = endRequest.endLocation.coordinates;
      if (!this.isValidCoordinate(latitude, longitude)) {
        res.status(400).json({
          success: false,
          error: 'Invalid GPS coordinates'
        });
        return;
      }

      // Validate business percentage if provided
      if (endRequest.businessPercentage !== undefined) {
        if (endRequest.businessPercentage < 0 || endRequest.businessPercentage > 100) {
          res.status(400).json({
            success: false,
            error: 'Business percentage must be between 0 and 100'
          });
          return;
        }
      }

      // Validate additional expenses if provided
      if (endRequest.additionalExpenses) {
        const expenses = endRequest.additionalExpenses;
        if ((expenses.tolls && expenses.tolls < 0) ||
            (expenses.parking && expenses.parking < 0) ||
            (expenses.fuel && expenses.fuel < 0) ||
            (expenses.other && expenses.other < 0)) {
          res.status(400).json({
            success: false,
            error: 'Additional expenses cannot be negative'
          });
          return;
        }
      }

      // Convert timestamp if provided as string
      if (typeof endRequest.endLocation.coordinates.timestamp === 'string') {
        endRequest.endLocation.coordinates.timestamp = new Date(endRequest.endLocation.coordinates.timestamp);
      }

      const trip = await this.mileageService.endTrip(
        tripId,
        endRequest,
        organizationId,
        userId
      );

      res.json({
        success: true,
        data: trip
      });

    } catch (error) {
      console.error('Error ending trip:', error);
      
      if (error.message.includes('not found') || error.message.includes('not in progress')) {
        res.status(404).json({
          success: false,
          error: error.message
        });
      } else if (error.message.includes('Invalid') || error.message.includes('must be')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to end trip'
        });
      }
    }
  }

  async createManualTrip(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const tripData = {
        ...req.body,
        organizationId,
        employeeId: req.body.employeeId || userId
      };

      // Validate required fields
      if (!tripData.purpose) {
        res.status(400).json({
          success: false,
          error: 'Trip purpose is required'
        });
        return;
      }

      if (!tripData.manualDistance || tripData.manualDistance <= 0) {
        res.status(400).json({
          success: false,
          error: 'Distance must be positive'
        });
        return;
      }

      if (tripData.manualDistance > 1000) {
        res.status(400).json({
          success: false,
          error: 'Distance seems unusually high (>1000 miles). Please verify.'
        });
        return;
      }

      if (!tripData.manualStartAddress || !tripData.manualEndAddress) {
        res.status(400).json({
          success: false,
          error: 'Start and end addresses are required'
        });
        return;
      }

      if (!tripData.startTime || !tripData.endTime) {
        res.status(400).json({
          success: false,
          error: 'Start and end times are required'
        });
        return;
      }

      // Convert date strings to Date objects
      if (typeof tripData.startTime === 'string') {
        tripData.startTime = new Date(tripData.startTime);
      }
      if (typeof tripData.endTime === 'string') {
        tripData.endTime = new Date(tripData.endTime);
      }

      // Validate date range
      if (tripData.startTime >= tripData.endTime) {
        res.status(400).json({
          success: false,
          error: 'End time must be after start time'
        });
        return;
      }

      // Validate business percentage
      if (tripData.businessJustification?.businessPercentage !== undefined) {
        const percentage = tripData.businessJustification.businessPercentage;
        if (percentage < 0 || percentage > 100) {
          res.status(400).json({
            success: false,
            error: 'Business percentage must be between 0 and 100'
          });
          return;
        }
      }

      // Set default values
      tripData.status = 'COMPLETED';
      tripData.waypoints = [];
      tripData.attachments = [];
      tripData.tags = tripData.tags || [];
      tripData.customFields = tripData.customFields || {};
      tripData.expenses = tripData.expenses || {
        mileageAmount: 0,
        currency: 'USD',
        rate: 0.67,
        tollsAmount: 0,
        parkingAmount: 0,
        fuelAmount: 0,
        otherAmount: 0
      };
      tripData.vehicle = tripData.vehicle || {};
      tripData.startLocation = {
        address: '',
        coordinates: { latitude: 0, longitude: 0, accuracy: 1000, timestamp: tripData.startTime }
      };
      tripData.endLocation = {
        address: '',
        coordinates: { latitude: 0, longitude: 0, accuracy: 1000, timestamp: tripData.endTime }
      };

      const trip = await this.mileageService.createManualTrip(tripData, userId, organizationId);

      res.status(201).json({
        success: true,
        data: trip
      });

    } catch (error) {
      console.error('Error creating manual trip:', error);
      
      if (error.message.includes('required') || error.message.includes('Invalid') || error.message.includes('must be')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to create manual trip'
        });
      }
    }
  }

  async getTrips(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      
      // Build filters from query parameters
      const filters: any = {};
      
      // Only allow employees to see their own trips unless they're admin
      if (!this.isAdmin(userId)) {
        filters.employeeId = userId;
      } else if (req.query.employeeId) {
        filters.employeeId = req.query.employeeId as string;
      }

      if (req.query.vehicleId) {
        filters.vehicleId = req.query.vehicleId as string;
      }

      if (req.query.status) {
        filters.status = (req.query.status as string).split(',');
      }

      if (req.query.startDate) {
        filters.startDate = new Date(req.query.startDate as string);
        if (isNaN(filters.startDate.getTime())) {
          res.status(400).json({
            success: false,
            error: 'Invalid start date format'
          });
          return;
        }
      }

      if (req.query.endDate) {
        filters.endDate = new Date(req.query.endDate as string);
        if (isNaN(filters.endDate.getTime())) {
          res.status(400).json({
            success: false,
            error: 'Invalid end date format'
          });
          return;
        }
      }

      if (req.query.purpose) {
        filters.purpose = req.query.purpose as string;
      }

      if (req.query.minDistance) {
        filters.minDistance = parseFloat(req.query.minDistance as string);
        if (isNaN(filters.minDistance) || filters.minDistance < 0) {
          res.status(400).json({
            success: false,
            error: 'Invalid minimum distance'
          });
          return;
        }
      }

      if (req.query.maxDistance) {
        filters.maxDistance = parseFloat(req.query.maxDistance as string);
        if (isNaN(filters.maxDistance) || filters.maxDistance < 0) {
          res.status(400).json({
            success: false,
            error: 'Invalid maximum distance'
          });
          return;
        }
      }

      if (req.query.limit) {
        filters.limit = parseInt(req.query.limit as string);
        if (isNaN(filters.limit) || filters.limit < 1 || filters.limit > 1000) {
          res.status(400).json({
            success: false,
            error: 'Limit must be between 1 and 1000'
          });
          return;
        }
      }

      if (req.query.offset) {
        filters.offset = parseInt(req.query.offset as string);
        if (isNaN(filters.offset) || filters.offset < 0) {
          res.status(400).json({
            success: false,
            error: 'Offset must be non-negative'
          });
          return;
        }
      }

      const result = await this.mileageService.getTrips(organizationId, filters);

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('Error getting trips:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get trips'
      });
    }
  }

  async getTripById(req: Request, res: Response): Promise<void> {
    try {
      const { tripId } = req.params;
      const { organizationId, userId } = req.user as any;

      // Get all trips and find the specific one
      const result = await this.mileageService.getTrips(organizationId, { limit: 1000 });
      const trip = result.trips.find(t => t.id === tripId);

      if (!trip) {
        res.status(404).json({
          success: false,
          error: 'Trip not found'
        });
        return;
      }

      // Check if user has permission to view this trip
      if (!this.isAdmin(userId) && trip.employeeId !== userId) {
        res.status(403).json({
          success: false,
          error: 'Insufficient permissions to view this trip'
        });
        return;
      }

      res.json({
        success: true,
        data: trip
      });

    } catch (error) {
      console.error('Error getting trip by ID:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get trip'
      });
    }
  }

  async getMileageAnalytics(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      const { startDate, endDate } = req.query;

      // Validate date parameters
      if (!startDate || !endDate) {
        res.status(400).json({
          success: false,
          error: 'Start date and end date are required'
        });
        return;
      }

      const parsedStartDate = new Date(startDate as string);
      const parsedEndDate = new Date(endDate as string);

      if (isNaN(parsedStartDate.getTime()) || isNaN(parsedEndDate.getTime())) {
        res.status(400).json({
          success: false,
          error: 'Invalid date format'
        });
        return;
      }

      if (parsedStartDate >= parsedEndDate) {
        res.status(400).json({
          success: false,
          error: 'Start date must be before end date'
        });
        return;
      }

      // Limit date range to prevent excessive data processing
      const maxDays = 365;
      const daysDiff = Math.ceil((parsedEndDate.getTime() - parsedStartDate.getTime()) / (1000 * 60 * 60 * 24));
      if (daysDiff > maxDays) {
        res.status(400).json({
          success: false,
          error: `Date range cannot exceed ${maxDays} days`
        });
        return;
      }

      const analytics = await this.mileageService.getMileageAnalytics(
        organizationId,
        parsedStartDate,
        parsedEndDate
      );

      res.json({
        success: true,
        data: analytics
      });

    } catch (error) {
      console.error('Error getting mileage analytics:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get mileage analytics'
      });
    }
  }

  async cancelTrip(req: Request, res: Response): Promise<void> {
    try {
      const { tripId } = req.params;
      const { organizationId, userId } = req.user as any;
      const { reason } = req.body;

      // Get all trips and find the specific one
      const result = await this.mileageService.getTrips(organizationId, { limit: 1000 });
      const trip = result.trips.find(t => t.id === tripId);

      if (!trip) {
        res.status(404).json({
          success: false,
          error: 'Trip not found'
        });
        return;
      }

      // Check if user has permission to cancel this trip
      if (!this.isAdmin(userId) && trip.employeeId !== userId) {
        res.status(403).json({
          success: false,
          error: 'Insufficient permissions to cancel this trip'
        });
        return;
      }

      // Check if trip can be cancelled
      if (trip.status !== 'IN_PROGRESS' && trip.status !== 'DRAFT') {
        res.status(400).json({
          success: false,
          error: 'Only in-progress or draft trips can be cancelled'
        });
        return;
      }

      // Update trip status (mock implementation)
      trip.status = 'CANCELLED';
      trip.notes = (trip.notes || '') + `\nCancelled: ${reason || 'No reason provided'}`;
      trip.lastModifiedBy = userId;
      trip.updatedAt = new Date();

      res.json({
        success: true,
        data: trip,
        message: 'Trip cancelled successfully'
      });

    } catch (error) {
      console.error('Error cancelling trip:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to cancel trip'
      });
    }
  }

  async getActiveTrip(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;

      // Get trips for the user
      const result = await this.mileageService.getTrips(organizationId, {
        employeeId: userId,
        status: ['IN_PROGRESS'],
        limit: 1
      });

      const activeTrip = result.trips[0] || null;

      res.json({
        success: true,
        data: {
          hasActiveTrip: !!activeTrip,
          activeTrip
        }
      });

    } catch (error) {
      console.error('Error getting active trip:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get active trip'
      });
    }
  }

  async exportTrips(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const { format = 'csv', startDate, endDate } = req.query;

      // Validate format
      if (!['csv', 'excel', 'pdf'].includes(format as string)) {
        res.status(400).json({
          success: false,
          error: 'Invalid export format. Must be csv, excel, or pdf'
        });
        return;
      }

      // Build filters
      const filters: any = { limit: 10000 };
      
      if (!this.isAdmin(userId)) {
        filters.employeeId = userId;
      }

      if (startDate) {
        filters.startDate = new Date(startDate as string);
      }

      if (endDate) {
        filters.endDate = new Date(endDate as string);
      }

      const result = await this.mileageService.getTrips(organizationId, filters);

      // Mock export data - in production, would generate actual file
      const exportData = {
        format,
        recordCount: result.trips.length,
        generatedAt: new Date(),
        downloadUrl: `https://api.example.com/exports/mileage-${Date.now()}.${format}`,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) // 24 hours
      };

      res.json({
        success: true,
        data: exportData,
        message: `Export prepared with ${result.trips.length} trips`
      });

    } catch (error) {
      console.error('Error exporting trips:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to export trips'
      });
    }
  }

  private isValidCoordinate(latitude: number, longitude: number): boolean {
    return latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
  }

  private isAdmin(userId: string): boolean {
    // Simplified admin check - in production, would check actual user roles
    return userId.includes('admin') || userId.includes('manager');
  }
}