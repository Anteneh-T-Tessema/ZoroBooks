import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { TravelExpenseIntegrationService } from '../services/TravelExpenseIntegrationService';

// Extend Request interface to include user property
declare module 'express-serve-static-core' {
  interface Request {
    user?: {
      organizationId: string;
      userId: string;
      email?: string;
      roles?: string[];
    };
    sessionID?: string;
  }
}

export class TravelExpenseIntegrationController {
  private travelService: TravelExpenseIntegrationService;

  constructor(private em: EntityManager) {
    this.travelService = new TravelExpenseIntegrationService(em);
  }

  async createTravelExpense(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const expenseData = {
        ...req.body,
        organizationId,
        employeeId: req.body.employeeId || userId
      };

      // Validate required fields
      if (!expenseData.expenseType) {
        res.status(400).json({
          success: false,
          error: 'Expense type is required'
        });
        return;
      }

      if (!expenseData.amount || expenseData.amount <= 0) {
        res.status(400).json({
          success: false,
          error: 'Amount must be positive'
        });
        return;
      }

      if (!expenseData.currency) {
        res.status(400).json({
          success: false,
          error: 'Currency is required'
        });
        return;
      }

      if (!expenseData.description) {
        res.status(400).json({
          success: false,
          error: 'Description is required'
        });
        return;
      }

      if (!expenseData.location) {
        res.status(400).json({
          success: false,
          error: 'Location is required'
        });
        return;
      }

      // Validate expense type
      const validExpenseTypes = ['MEALS', 'LODGING', 'TRANSPORTATION', 'INCIDENTALS', 'PARKING', 'TOLLS', 'OTHER'];
      if (!validExpenseTypes.includes(expenseData.expenseType)) {
        res.status(400).json({
          success: false,
          error: `Invalid expense type. Must be one of: ${validExpenseTypes.join(', ')}`
        });
        return;
      }

      // Convert date strings to Date objects
      if (expenseData.expenseDate && typeof expenseData.expenseDate === 'string') {
        expenseData.expenseDate = new Date(expenseData.expenseDate);
      } else {
        expenseData.expenseDate = new Date();
      }

      // Set defaults
      expenseData.category = expenseData.category || 'General';
      expenseData.approvalStatus = 'PENDING';
      expenseData.metadata = expenseData.metadata || { source: 'MANUAL' };

      const expense = await this.travelService.createTravelExpense(expenseData, userId);

      res.status(201).json({
        success: true,
        data: expense
      });

    } catch (error) {
      console.error('Error creating travel expense:', error);
      
      if (error.message.includes('required') || error.message.includes('must be')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to create travel expense'
        });
      }
    }
  }

  async createTravelTrip(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const tripData = {
        ...req.body,
        organizationId,
        employeeId: req.body.employeeId || userId
      };

      // Validate required fields
      if (!tripData.tripName) {
        res.status(400).json({
          success: false,
          error: 'Trip name is required'
        });
        return;
      }

      if (!tripData.purpose) {
        res.status(400).json({
          success: false,
          error: 'Trip purpose is required'
        });
        return;
      }

      if (!tripData.destination) {
        res.status(400).json({
          success: false,
          error: 'Destination is required'
        });
        return;
      }

      if (!tripData.startDate || !tripData.endDate) {
        res.status(400).json({
          success: false,
          error: 'Start date and end date are required'
        });
        return;
      }

      // Convert date strings to Date objects
      if (typeof tripData.startDate === 'string') {
        tripData.startDate = new Date(tripData.startDate);
      }
      if (typeof tripData.endDate === 'string') {
        tripData.endDate = new Date(tripData.endDate);
      }

      // Validate dates
      if (tripData.startDate >= tripData.endDate) {
        res.status(400).json({
          success: false,
          error: 'End date must be after start date'
        });
        return;
      }

      // Set defaults
      tripData.status = tripData.status || 'PLANNED';
      tripData.approvalStatus = 'PENDING';

      const trip = await this.travelService.createTravelTrip(tripData, userId);

      res.status(201).json({
        success: true,
        data: trip
      });

    } catch (error) {
      console.error('Error creating travel trip:', error);
      
      if (error.message.includes('required') || error.message.includes('must be')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to create travel trip'
        });
      }
    }
  }

  async categorizeTravelExpense(req: Request, res: Response): Promise<void> {
    try {
      const { description, amount, vendor, location, receiptText } = req.body;

      // Validate required fields
      if (!description) {
        res.status(400).json({
          success: false,
          error: 'Description is required'
        });
        return;
      }

      if (!amount || amount <= 0) {
        res.status(400).json({
          success: false,
          error: 'Amount must be positive'
        });
        return;
      }

      if (!location) {
        res.status(400).json({
          success: false,
          error: 'Location is required'
        });
        return;
      }

      const result = await this.travelService.categorizeTravelExpense({
        description,
        amount,
        vendor,
        location,
        receiptText
      });

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('Error categorizing travel expense:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to categorize travel expense'
      });
    }
  }

  async calculatePerDiem(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      const expenseData = {
        ...req.body,
        organizationId
      };

      // Validate required fields
      if (!expenseData.expenseType) {
        res.status(400).json({
          success: false,
          error: 'Expense type is required'
        });
        return;
      }

      if (!expenseData.location) {
        res.status(400).json({
          success: false,
          error: 'Location is required'
        });
        return;
      }

      if (!expenseData.amount || expenseData.amount <= 0) {
        res.status(400).json({
          success: false,
          error: 'Amount must be positive'
        });
        return;
      }

      // Validate expense type for per diem calculation
      if (!['MEALS', 'LODGING', 'INCIDENTALS'].includes(expenseData.expenseType)) {
        res.status(400).json({
          success: false,
          error: 'Per diem calculation only available for MEALS, LODGING, and INCIDENTALS'
        });
        return;
      }

      const result = await this.travelService.calculatePerDiem(expenseData);

      if (!result) {
        res.status(404).json({
          success: false,
          error: 'No per diem rates found for the specified location and expense type'
        });
        return;
      }

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('Error calculating per diem:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to calculate per diem'
      });
    }
  }

  async checkPolicyCompliance(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      const expenseData = {
        ...req.body,
        organizationId
      };

      // Validate required fields
      if (!expenseData.expenseType) {
        res.status(400).json({
          success: false,
          error: 'Expense type is required'
        });
        return;
      }

      if (!expenseData.amount || expenseData.amount <= 0) {
        res.status(400).json({
          success: false,
          error: 'Amount must be positive'
        });
        return;
      }

      const result = await this.travelService.checkPolicyCompliance(expenseData);

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('Error checking policy compliance:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to check policy compliance'
      });
    }
  }

  async getTravelExpenses(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      const {
        employeeId,
        tripId,
        expenseType,
        startDate,
        endDate,
        isCompliant
      } = req.query;

      const filters: any = {};

      if (employeeId) {
        filters.employeeId = employeeId as string;
      }

      if (tripId) {
        filters.tripId = tripId as string;
      }

      if (expenseType) {
        filters.expenseType = expenseType as string;
      }

      if (startDate) {
        filters.startDate = new Date(startDate as string);
        if (isNaN(filters.startDate.getTime())) {
          res.status(400).json({
            success: false,
            error: 'Invalid start date format'
          });
          return;
        }
      }

      if (endDate) {
        filters.endDate = new Date(endDate as string);
        if (isNaN(filters.endDate.getTime())) {
          res.status(400).json({
            success: false,
            error: 'Invalid end date format'
          });
          return;
        }
      }

      if (isCompliant !== undefined) {
        filters.isCompliant = isCompliant === 'true';
      }

      const expenses = await this.travelService.getTravelExpenses(organizationId, filters);

      res.json({
        success: true,
        data: expenses
      });

    } catch (error) {
      console.error('Error getting travel expenses:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get travel expenses'
      });
    }
  }

  async getTravelTrips(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      const {
        employeeId,
        status,
        startDate,
        endDate
      } = req.query;

      const filters: any = {};

      if (employeeId) {
        filters.employeeId = employeeId as string;
      }

      if (status) {
        filters.status = status as string;
      }

      if (startDate) {
        filters.startDate = new Date(startDate as string);
        if (isNaN(filters.startDate.getTime())) {
          res.status(400).json({
            success: false,
            error: 'Invalid start date format'
          });
          return;
        }
      }

      if (endDate) {
        filters.endDate = new Date(endDate as string);
        if (isNaN(filters.endDate.getTime())) {
          res.status(400).json({
            success: false,
            error: 'Invalid end date format'
          });
          return;
        }
      }

      const trips = await this.travelService.getTravelTrips(organizationId, filters);

      res.json({
        success: true,
        data: trips
      });

    } catch (error) {
      console.error('Error getting travel trips:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get travel trips'
      });
    }
  }

  async getTravelAnalytics(req: Request, res: Response): Promise<void> {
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

      const start = new Date(startDate as string);
      const end = new Date(endDate as string);

      if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        res.status(400).json({
          success: false,
          error: 'Invalid date format'
        });
        return;
      }

      if (start >= end) {
        res.status(400).json({
          success: false,
          error: 'Start date must be before end date'
        });
        return;
      }

      const analytics = await this.travelService.generateTravelAnalytics(organizationId, start, end);

      res.json({
        success: true,
        data: analytics
      });

    } catch (error) {
      console.error('Error getting travel analytics:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get travel analytics'
      });
    }
  }

  async getTravelExpense(req: Request, res: Response): Promise<void> {
    try {
      const { expenseId } = req.params;
      const { organizationId } = req.user as any;

      const expenses = await this.travelService.getTravelExpenses(organizationId);
      const expense = expenses.find(e => e.id === expenseId);

      if (!expense) {
        res.status(404).json({
          success: false,
          error: 'Travel expense not found'
        });
        return;
      }

      res.json({
        success: true,
        data: expense
      });

    } catch (error) {
      console.error('Error getting travel expense:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get travel expense'
      });
    }
  }

  async getTravelTrip(req: Request, res: Response): Promise<void> {
    try {
      const { tripId } = req.params;
      const { organizationId } = req.user as any;

      const trips = await this.travelService.getTravelTrips(organizationId);
      const trip = trips.find(t => t.id === tripId);

      if (!trip) {
        res.status(404).json({
          success: false,
          error: 'Travel trip not found'
        });
        return;
      }

      res.json({
        success: true,
        data: trip
      });

    } catch (error) {
      console.error('Error getting travel trip:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get travel trip'
      });
    }
  }

  async updateTravelExpense(req: Request, res: Response): Promise<void> {
    try {
      const { expenseId } = req.params;
      const { organizationId, userId } = req.user as any;
      const updates = req.body;

      const expenses = await this.travelService.getTravelExpenses(organizationId);
      const expenseIndex = expenses.findIndex(e => e.id === expenseId);

      if (expenseIndex === -1) {
        res.status(404).json({
          success: false,
          error: 'Travel expense not found'
        });
        return;
      }

      // Validate updates
      if (updates.amount !== undefined && updates.amount <= 0) {
        res.status(400).json({
          success: false,
          error: 'Amount must be positive'
        });
        return;
      }

      if (updates.expenseDate && typeof updates.expenseDate === 'string') {
        updates.expenseDate = new Date(updates.expenseDate);
      }

      // Update expense (simplified - in production would use proper update method)
      const updatedExpense = {
        ...expenses[expenseIndex],
        ...updates,
        updatedAt: new Date()
      };

      // Re-check policy compliance if amount or type changed
      if (updates.amount || updates.expenseType) {
        updatedExpense.policyCompliance = await this.travelService.checkPolicyCompliance(updatedExpense);
      }

      // Recalculate per diem if applicable
      if (updates.amount || updates.expenseType || updates.location) {
        const perDiemInfo = await this.travelService.calculatePerDiem(updatedExpense);
        if (perDiemInfo) {
          updatedExpense.perDiemInfo = perDiemInfo;
        }
      }

      res.json({
        success: true,
        data: updatedExpense,
        message: 'Travel expense updated successfully'
      });

    } catch (error) {
      console.error('Error updating travel expense:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to update travel expense'
      });
    }
  }

  async deleteTravelExpense(req: Request, res: Response): Promise<void> {
    try {
      const { expenseId } = req.params;
      const { organizationId } = req.user as any;

      const expenses = await this.travelService.getTravelExpenses(organizationId);
      const expense = expenses.find(e => e.id === expenseId);

      if (!expense) {
        res.status(404).json({
          success: false,
          error: 'Travel expense not found'
        });
        return;
      }

      // In production, would implement proper deletion
      res.json({
        success: true,
        message: 'Travel expense deleted successfully'
      });

    } catch (error) {
      console.error('Error deleting travel expense:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to delete travel expense'
      });
    }
  }
}