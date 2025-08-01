import { EntityManager } from '@mikro-orm/core';
import { AuditLogService } from './AuditLogService';

export interface GPSCoordinate {
  latitude: number;
  longitude: number;
  accuracy: number; // meters
  altitude?: number;
  timestamp: Date;
}

export interface MileageTrip {
  id: string;
  organizationId: string;
  employeeId: string;
  vehicleId?: string;
  tripName?: string;
  purpose: string;
  startLocation: {
    address: string;
    coordinates: GPSCoordinate;
    isHome?: boolean;
    isOffice?: boolean;
  };
  endLocation: {
    address: string;
    coordinates: GPSCoordinate;
    isHome?: boolean;
    isOffice?: boolean;
  };
  waypoints: Array<{
    coordinates: GPSCoordinate;
    address?: string;
    stopDuration?: number; // minutes
    purpose?: string;
  }>;
  startTime: Date;
  endTime: Date;
  status: 'DRAFT' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';
  trackingMethod: 'GPS_AUTO' | 'GPS_MANUAL' | 'MANUAL_ENTRY' | 'IMPORTED';
  distance: {
    total: number; // miles or kilometers
    business: number;
    personal: number;
    unit: 'MILES' | 'KILOMETERS';
  };
  route: {
    coordinates: GPSCoordinate[];
    encodedPolyline?: string; // Google Maps encoded polyline
    mapProvider: 'GOOGLE' | 'MAPBOX' | 'APPLE' | 'MANUAL';
    routeQuality: 'HIGH' | 'MEDIUM' | 'LOW';
    trafficConditions?: 'LIGHT' | 'MODERATE' | 'HEAVY';
  };
  businessJustification?: {
    isBusinessTrip: boolean;
    businessPercentage: number; // 0-100
    justification: string;
    clientId?: string;
    projectId?: string;
    meetingDetails?: string;
  };
  expenses: {
    mileageAmount: number;
    currency: string;
    rate: number; // per mile/km
    tollsAmount?: number;
    parkingAmount?: number;
    fuelAmount?: number;
    otherAmount?: number;
  };
  vehicle: {
    make?: string;
    model?: string;
    year?: number;
    licensePlate?: string;
    odometerStart?: number;
    odometerEnd?: number;
    fuelType?: 'GASOLINE' | 'DIESEL' | 'ELECTRIC' | 'HYBRID';
  };
  metadata: {
    deviceInfo?: {
      platform: 'IOS' | 'ANDROID' | 'WEB';
      appVersion?: string;
      deviceModel?: string;
    };
    gpsAccuracy: {
      average: number;
      minimum: number;
      maximum: number;
    };
    batteryOptimization?: boolean;
    backgroundTracking?: boolean;
    dataUsage?: number; // bytes
  };
  attachments: string[]; // Receipt IDs for tolls, parking, etc.
  notes?: string;
  tags: string[];
  customFields: Record<string, any>;
  createdBy: string;
  lastModifiedBy: string;
  createdAt: Date;
  updatedAt: Date;
  submittedAt?: Date;
  approvedAt?: Date;
  approvedBy?: string;
}

export interface Vehicle {
  id: string;
  organizationId: string;
  employeeId?: string; // If assigned to specific employee
  make: string;
  model: string;
  year: number;
  licensePlate: string;
  vin?: string;
  color?: string;
  fuelType: 'GASOLINE' | 'DIESEL' | 'ELECTRIC' | 'HYBRID';
  engineSize?: string;
  transmission?: 'MANUAL' | 'AUTOMATIC' | 'CVT';
  mileageRate?: number; // Custom rate for this vehicle
  isActive: boolean;
  isPersonal: boolean;
  isCompany: boolean;
  insuranceInfo?: {
    provider: string;
    policyNumber: string;
    expiryDate: Date;
  };
  registrationInfo?: {
    state: string;
    expiryDate: Date;
  };
  maintenanceSchedule?: {
    lastService: Date;
    nextService: Date;
    mileageAtLastService: number;
  };
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface MileageRate {
  id: string;
  organizationId: string;
  name: string;
  rate: number;
  currency: string;
  unit: 'MILES' | 'KILOMETERS';
  effectiveDate: Date;
  expiryDate?: Date;
  isActive: boolean;
  rateType: 'IRS_STANDARD' | 'COMPANY_CUSTOM' | 'VEHICLE_SPECIFIC' | 'EMPLOYEE_SPECIFIC';
  applicableVehicleTypes?: string[];
  applicableEmployeeRoles?: string[];
  region?: string;
  description?: string;
  source?: string; // e.g., "IRS 2024 Standard Rate"
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface TripStartRequest {
  employeeId: string;
  vehicleId?: string;
  purpose: string;
  startLocation: {
    coordinates: GPSCoordinate;
    address?: string;
  };
  tripName?: string;
  projectId?: string;
  clientId?: string;
  estimatedDistance?: number;
  notes?: string;
}

export interface TripUpdateRequest {
  coordinates: GPSCoordinate;
  waypoint?: {
    address?: string;
    stopDuration?: number;
    purpose?: string;
  };
  vehicleInfo?: {
    odometerReading?: number;
    fuelLevel?: number;
  };
}

export interface TripEndRequest {
  endLocation: {
    coordinates: GPSCoordinate;
    address?: string;
  };
  finalOdometerReading?: number;
  businessPercentage?: number;
  businessJustification?: string;
  additionalExpenses?: {
    tolls?: number;
    parking?: number;
    fuel?: number;
    other?: number;
  };
  notes?: string;
}

export interface MileageAnalytics {
  organizationId: string;
  period: {
    startDate: Date;
    endDate: Date;
  };
  summary: {
    totalTrips: number;
    totalDistance: number;
    totalBusinessDistance: number;
    totalPersonalDistance: number;
    totalMileageExpense: number;
    averageTripDistance: number;
    averageBusinessPercentage: number;
  };
  byEmployee: Array<{
    employeeId: string;
    employeeName: string;
    tripCount: number;
    totalDistance: number;
    businessDistance: number;
    mileageExpense: number;
    averageTripsPerWeek: number;
  }>;
  byVehicle: Array<{
    vehicleId: string;
    vehicleInfo: string;
    tripCount: number;
    totalDistance: number;
    utilizationRate: number;
    maintenanceDue: boolean;
  }>;
  byPurpose: Array<{
    purpose: string;
    tripCount: number;
    totalDistance: number;
    averageDistance: number;
  }>;
  trends: Array<{
    period: string;
    tripCount: number;
    totalDistance: number;
    mileageExpense: number;
  }>;
  insights: {
    topRoutes: Array<{
      route: string;
      frequency: number;
      averageDistance: number;
    }>;
    peakTravelDays: string[];
    costSavingsOpportunities: Array<{
      type: string;
      description: string;
      estimatedSavings: number;
    }>;
    complianceIssues: Array<{
      type: string;
      description: string;
      affectedTrips: number;
    }>;
  };
}

export class MileageTrackingService {
  private auditLogService: AuditLogService;
  private activeTrips: Map<string, MileageTrip> = new Map();
  private vehicles: Map<string, Vehicle[]> = new Map();
  private mileageRates: Map<string, MileageRate[]> = new Map();
  private trips: Map<string, MileageTrip[]> = new Map();

  constructor(private em: EntityManager) {
    this.auditLogService = new AuditLogService(em);
    this.initializeTestData();
  }

  async startTrip(
    request: TripStartRequest,
    organizationId: string
  ): Promise<MileageTrip> {
    try {
      // Validate request
      await this.validateTripStartRequest(request, organizationId);

      // Check if employee has an active trip
      const activeTrip = this.getActiveTripForEmployee(request.employeeId, organizationId);
      if (activeTrip) {
        throw new Error('Employee already has an active trip. Please end the current trip first.');
      }

      // Get vehicle information if provided
      let vehicleInfo = {};
      if (request.vehicleId) {
        const vehicle = await this.getVehicleById(request.vehicleId, organizationId);
        if (vehicle) {
          vehicleInfo = {
            make: vehicle.make,
            model: vehicle.model,
            year: vehicle.year,
            licensePlate: vehicle.licensePlate,
            fuelType: vehicle.fuelType
          };
        }
      }

      // Reverse geocode start location if address not provided
      const startAddress = request.startLocation.address || 
        await this.reverseGeocode(request.startLocation.coordinates);

      // Create new trip
      const trip: MileageTrip = {
        id: this.generateId(),
        organizationId,
        employeeId: request.employeeId,
        vehicleId: request.vehicleId,
        tripName: request.tripName,
        purpose: request.purpose,
        startLocation: {
          address: startAddress,
          coordinates: request.startLocation.coordinates,
          isHome: this.isHomeLocation(startAddress),
          isOffice: this.isOfficeLocation(startAddress)
        },
        endLocation: {
          address: '',
          coordinates: { latitude: 0, longitude: 0, accuracy: 0, timestamp: new Date() }
        },
        waypoints: [],
        startTime: new Date(),
        endTime: new Date(),
        status: 'IN_PROGRESS',
        trackingMethod: 'GPS_AUTO',
        distance: {
          total: 0,
          business: 0,
          personal: 0,
          unit: 'MILES'
        },
        route: {
          coordinates: [request.startLocation.coordinates],
          mapProvider: 'GOOGLE',
          routeQuality: 'HIGH'
        },
        businessJustification: {
          isBusinessTrip: true,
          businessPercentage: 100,
          justification: request.purpose,
          clientId: request.clientId,
          projectId: request.projectId
        },
        expenses: {
          mileageAmount: 0,
          currency: 'USD',
          rate: await this.getCurrentMileageRate(organizationId, request.vehicleId),
          tollsAmount: 0,
          parkingAmount: 0,
          fuelAmount: 0,
          otherAmount: 0
        },
        vehicle: vehicleInfo,
        metadata: {
          gpsAccuracy: {
            average: request.startLocation.coordinates.accuracy,
            minimum: request.startLocation.coordinates.accuracy,
            maximum: request.startLocation.coordinates.accuracy
          },
          backgroundTracking: true,
          batteryOptimization: false
        },
        attachments: [],
        notes: request.notes,
        tags: [],
        customFields: {},
        createdBy: request.employeeId,
        lastModifiedBy: request.employeeId,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      // Store active trip
      this.activeTrips.set(`${organizationId}-${request.employeeId}`, trip);

      // Store in trips collection
      const orgTrips = this.trips.get(organizationId) || [];
      orgTrips.push(trip);
      this.trips.set(organizationId, orgTrips);

      // Log trip start
      await this.auditLogService.logAction({
        organizationId,
        userId: request.employeeId,
        userEmail: '',
        action: 'MILEAGE_TRIP_STARTED',
        resource: 'MILEAGE_TRIP',
        resourceId: trip.id,
        details: {
          purpose: trip.purpose,
          startLocation: trip.startLocation.address,
          vehicleId: trip.vehicleId,
          estimatedDistance: request.estimatedDistance
        },
        ipAddress: 'MOBILE',
        userAgent: 'MOBILE_APP',
        severity: 'LOW',
        category: 'MILEAGE_TRACKING',
        success: true
      });

      return trip;

    } catch (error) {
      // Log trip start failure
      await this.auditLogService.logAction({
        organizationId,
        userId: request.employeeId,
        userEmail: '',
        action: 'MILEAGE_TRIP_START_FAILED',
        resource: 'MILEAGE_TRIP',
        resourceId: 'unknown',
        details: {
          error: error.message,
          purpose: request.purpose,
          startLocation: request.startLocation.address
        },
        ipAddress: 'MOBILE',
        userAgent: 'MOBILE_APP',
        severity: 'HIGH',
        category: 'MILEAGE_TRACKING',
        success: false
      });

      throw error;
    }
  }

  async updateTrip(
    tripId: string,
    request: TripUpdateRequest,
    organizationId: string,
    employeeId: string
  ): Promise<MileageTrip> {
    try {
      // Get active trip
      const trip = this.activeTrips.get(`${organizationId}-${employeeId}`);
      if (!trip || trip.id !== tripId) {
        throw new Error('Active trip not found');
      }

      if (trip.status !== 'IN_PROGRESS') {
        throw new Error('Trip is not in progress');
      }

      // Add GPS coordinate to route
      trip.route.coordinates.push(request.coordinates);

      // Update GPS accuracy metrics
      trip.metadata.gpsAccuracy.average = this.calculateAverageAccuracy(trip.route.coordinates);
      trip.metadata.gpsAccuracy.minimum = Math.min(
        trip.metadata.gpsAccuracy.minimum,
        request.coordinates.accuracy
      );
      trip.metadata.gpsAccuracy.maximum = Math.max(
        trip.metadata.gpsAccuracy.maximum,
        request.coordinates.accuracy
      );

      // Add waypoint if provided
      if (request.waypoint) {
        const waypoint = {
          coordinates: request.coordinates,
          address: request.waypoint.address || await this.reverseGeocode(request.coordinates),
          stopDuration: request.waypoint.stopDuration,
          purpose: request.waypoint.purpose
        };
        trip.waypoints.push(waypoint);
      }

      // Update vehicle info if provided
      if (request.vehicleInfo) {
        if (request.vehicleInfo.odometerReading) {
          trip.vehicle.odometerEnd = request.vehicleInfo.odometerReading;
        }
      }

      // Calculate current distance
      trip.distance.total = this.calculateTotalDistance(trip.route.coordinates);

      // Update trip
      trip.lastModifiedBy = employeeId;
      trip.updatedAt = new Date();

      // Update stored trip
      this.activeTrips.set(`${organizationId}-${employeeId}`, trip);

      return trip;

    } catch (error) {
      // Log update failure
      await this.auditLogService.logAction({
        organizationId,
        userId: employeeId,
        userEmail: '',
        action: 'MILEAGE_TRIP_UPDATE_FAILED',
        resource: 'MILEAGE_TRIP',
        resourceId: tripId,
        details: {
          error: error.message
        },
        ipAddress: 'MOBILE',
        userAgent: 'MOBILE_APP',
        severity: 'MEDIUM',
        category: 'MILEAGE_TRACKING',
        success: false
      });

      throw error;
    }
  }

  async endTrip(
    tripId: string,
    request: TripEndRequest,
    organizationId: string,
    employeeId: string
  ): Promise<MileageTrip> {
    try {
      // Get active trip
      const trip = this.activeTrips.get(`${organizationId}-${employeeId}`);
      if (!trip || trip.id !== tripId) {
        throw new Error('Active trip not found');
      }

      if (trip.status !== 'IN_PROGRESS') {
        throw new Error('Trip is not in progress');
      }

      // Set end location
      const endAddress = request.endLocation.address || 
        await this.reverseGeocode(request.endLocation.coordinates);

      trip.endLocation = {
        address: endAddress,
        coordinates: request.endLocation.coordinates,
        isHome: this.isHomeLocation(endAddress),
        isOffice: this.isOfficeLocation(endAddress)
      };

      // Add final coordinate to route
      trip.route.coordinates.push(request.endLocation.coordinates);

      // Set end time
      trip.endTime = new Date();

      // Calculate final distance
      trip.distance.total = this.calculateTotalDistance(trip.route.coordinates);

      // Set business/personal split
      const businessPercentage = request.businessPercentage ?? 100;
      trip.distance.business = (trip.distance.total * businessPercentage) / 100;
      trip.distance.personal = trip.distance.total - trip.distance.business;

      // Update business justification
      if (trip.businessJustification) {
        trip.businessJustification.businessPercentage = businessPercentage;
        if (request.businessJustification) {
          trip.businessJustification.justification = request.businessJustification;
        }
      }

      // Calculate mileage expense
      trip.expenses.mileageAmount = trip.distance.business * trip.expenses.rate;

      // Add additional expenses
      if (request.additionalExpenses) {
        trip.expenses.tollsAmount = request.additionalExpenses.tolls || 0;
        trip.expenses.parkingAmount = request.additionalExpenses.parking || 0;
        trip.expenses.fuelAmount = request.additionalExpenses.fuel || 0;
        trip.expenses.otherAmount = request.additionalExpenses.other || 0;
      }

      // Update vehicle odometer
      if (request.finalOdometerReading) {
        trip.vehicle.odometerEnd = request.finalOdometerReading;
      }

      // Add notes
      if (request.notes) {
        trip.notes = (trip.notes || '') + '\n' + request.notes;
      }

      // Update trip status and metadata
      trip.status = 'COMPLETED';
      trip.lastModifiedBy = employeeId;
      trip.updatedAt = new Date();

      // Generate route quality assessment
      trip.route.routeQuality = this.assessRouteQuality(trip);

      // Remove from active trips
      this.activeTrips.delete(`${organizationId}-${employeeId}`);

      // Update stored trip
      const orgTrips = this.trips.get(organizationId) || [];
      const tripIndex = orgTrips.findIndex(t => t.id === trip.id);
      if (tripIndex >= 0) {
        orgTrips[tripIndex] = trip;
        this.trips.set(organizationId, orgTrips);
      }

      // Log trip completion
      await this.auditLogService.logAction({
        organizationId,
        userId: employeeId,
        userEmail: '',
        action: 'MILEAGE_TRIP_COMPLETED',
        resource: 'MILEAGE_TRIP',
        resourceId: trip.id,
        details: {
          totalDistance: trip.distance.total,
          businessDistance: trip.distance.business,
          mileageAmount: trip.expenses.mileageAmount,
          duration: Math.round((trip.endTime.getTime() - trip.startTime.getTime()) / 60000), // minutes
          endLocation: trip.endLocation.address,
          routeQuality: trip.route.routeQuality
        },
        ipAddress: 'MOBILE',
        userAgent: 'MOBILE_APP',
        severity: 'LOW',
        category: 'MILEAGE_TRACKING',
        success: true
      });

      return trip;

    } catch (error) {
      // Log trip end failure
      await this.auditLogService.logAction({
        organizationId,
        userId: employeeId,
        userEmail: '',
        action: 'MILEAGE_TRIP_END_FAILED',
        resource: 'MILEAGE_TRIP',
        resourceId: tripId,
        details: {
          error: error.message
        },
        ipAddress: 'MOBILE',
        userAgent: 'MOBILE_APP',
        severity: 'HIGH',
        category: 'MILEAGE_TRACKING',
        success: false
      });

      throw error;
    }
  }

  async createManualTrip(
    tripData: Omit<MileageTrip, 'id' | 'createdAt' | 'updatedAt' | 'route' | 'metadata'> & {
      manualDistance: number;
      manualStartAddress: string;
      manualEndAddress: string;
    },
    createdBy: string,
    organizationId: string
  ): Promise<MileageTrip> {
    try {
      // Validate manual trip data
      await this.validateManualTripData(tripData, organizationId);

      // Geocode addresses if coordinates not provided
      const startCoordinates = tripData.startLocation.coordinates.latitude === 0 ?
        await this.geocodeAddress(tripData.manualStartAddress) :
        tripData.startLocation.coordinates;

      const endCoordinates = tripData.endLocation.coordinates.latitude === 0 ?
        await this.geocodeAddress(tripData.manualEndAddress) :
        tripData.endLocation.coordinates;

      // Create manual trip
      const trip: MileageTrip = {
        ...tripData,
        id: this.generateId(),
        trackingMethod: 'MANUAL_ENTRY',
        startLocation: {
          address: tripData.manualStartAddress,
          coordinates: startCoordinates
        },
        endLocation: {
          address: tripData.manualEndAddress,
          coordinates: endCoordinates
        },
        distance: {
          total: tripData.manualDistance,
          business: (tripData.manualDistance * (tripData.businessJustification?.businessPercentage || 100)) / 100,
          personal: tripData.manualDistance - ((tripData.manualDistance * (tripData.businessJustification?.businessPercentage || 100)) / 100),
          unit: 'MILES'
        },
        route: {
          coordinates: [startCoordinates, endCoordinates],
          mapProvider: 'MANUAL',
          routeQuality: 'LOW'
        },
        metadata: {
          gpsAccuracy: {
            average: 1000, // Low accuracy for manual entry
            minimum: 1000,
            maximum: 1000
          }
        },
        createdBy,
        lastModifiedBy: createdBy,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      // Calculate mileage expense
      trip.expenses.mileageAmount = trip.distance.business * trip.expenses.rate;

      // Store trip
      const orgTrips = this.trips.get(organizationId) || [];
      orgTrips.push(trip);
      this.trips.set(organizationId, orgTrips);

      // Log manual trip creation
      await this.auditLogService.logAction({
        organizationId,
        userId: createdBy,
        userEmail: '',
        action: 'MANUAL_MILEAGE_TRIP_CREATED',
        resource: 'MILEAGE_TRIP',
        resourceId: trip.id,
        details: {
          purpose: trip.purpose,
          distance: trip.distance.total,
          businessDistance: trip.distance.business,
          mileageAmount: trip.expenses.mileageAmount,
          startLocation: trip.startLocation.address,
          endLocation: trip.endLocation.address
        },
        ipAddress: 'WEB',
        userAgent: 'WEB_APP',
        severity: 'LOW',
        category: 'MILEAGE_TRACKING',
        success: true
      });

      return trip;

    } catch (error) {
      // Log manual trip creation failure
      await this.auditLogService.logAction({
        organizationId,
        userId: createdBy,
        userEmail: '',
        action: 'MANUAL_MILEAGE_TRIP_CREATE_FAILED',
        resource: 'MILEAGE_TRIP',
        resourceId: 'unknown',
        details: {
          error: error.message,
          purpose: tripData.purpose
        },
        ipAddress: 'WEB',
        userAgent: 'WEB_APP',
        severity: 'HIGH',
        category: 'MILEAGE_TRACKING',
        success: false
      });

      throw error;
    }
  }

  async getTrips(
    organizationId: string,
    filters: {
      employeeId?: string;
      vehicleId?: string;
      status?: string[];
      startDate?: Date;
      endDate?: Date;
      purpose?: string;
      minDistance?: number;
      maxDistance?: number;
      limit?: number;
      offset?: number;
    } = {}
  ): Promise<{
    trips: MileageTrip[];
    total: number;
    page: number;
    pageSize: number;
    hasMore: boolean;
  }> {
    let trips = this.trips.get(organizationId) || [];

    // Apply filters
    if (filters.employeeId) {
      trips = trips.filter(t => t.employeeId === filters.employeeId);
    }

    if (filters.vehicleId) {
      trips = trips.filter(t => t.vehicleId === filters.vehicleId);
    }

    if (filters.status && filters.status.length > 0) {
      trips = trips.filter(t => filters.status!.includes(t.status));
    }

    if (filters.startDate) {
      trips = trips.filter(t => t.startTime >= filters.startDate!);
    }

    if (filters.endDate) {
      trips = trips.filter(t => t.startTime <= filters.endDate!);
    }

    if (filters.purpose) {
      trips = trips.filter(t => t.purpose.toLowerCase().includes(filters.purpose!.toLowerCase()));
    }

    if (filters.minDistance !== undefined) {
      trips = trips.filter(t => t.distance.total >= filters.minDistance!);
    }

    if (filters.maxDistance !== undefined) {
      trips = trips.filter(t => t.distance.total <= filters.maxDistance!);
    }

    // Sort by start time descending
    trips.sort((a, b) => b.startTime.getTime() - a.startTime.getTime());

    // Apply pagination
    const limit = Math.min(filters.limit || 50, 1000);
    const offset = filters.offset || 0;
    const paginatedTrips = trips.slice(offset, offset + limit);

    return {
      trips: paginatedTrips,
      total: trips.length,
      page: Math.floor(offset / limit) + 1,
      pageSize: limit,
      hasMore: offset + limit < trips.length
    };
  }

  async getMileageAnalytics(
    organizationId: string,
    startDate: Date,
    endDate: Date
  ): Promise<MileageAnalytics> {
    const trips = (this.trips.get(organizationId) || [])
      .filter(t => t.startTime >= startDate && t.startTime <= endDate && t.status === 'COMPLETED');

    // Calculate summary metrics
    const totalTrips = trips.length;
    const totalDistance = trips.reduce((sum, t) => sum + t.distance.total, 0);
    const totalBusinessDistance = trips.reduce((sum, t) => sum + t.distance.business, 0);
    const totalPersonalDistance = trips.reduce((sum, t) => sum + t.distance.personal, 0);
    const totalMileageExpense = trips.reduce((sum, t) => sum + t.expenses.mileageAmount, 0);
    const averageTripDistance = totalTrips > 0 ? totalDistance / totalTrips : 0;
    const averageBusinessPercentage = totalTrips > 0 ? 
      trips.reduce((sum, t) => sum + (t.businessJustification?.businessPercentage || 0), 0) / totalTrips : 0;

    // Group by employee
    const employeeMap = new Map<string, any>();
    trips.forEach(trip => {
      const existing = employeeMap.get(trip.employeeId) || {
        employeeId: trip.employeeId,
        employeeName: `Employee ${trip.employeeId}`,
        tripCount: 0,
        totalDistance: 0,
        businessDistance: 0,
        mileageExpense: 0
      };
      
      existing.tripCount += 1;
      existing.totalDistance += trip.distance.total;
      existing.businessDistance += trip.distance.business;
      existing.mileageExpense += trip.expenses.mileageAmount;
      
      employeeMap.set(trip.employeeId, existing);
    });

    const byEmployee = Array.from(employeeMap.values()).map(emp => ({
      ...emp,
      averageTripsPerWeek: emp.tripCount / Math.max(1, Math.ceil((endDate.getTime() - startDate.getTime()) / (7 * 24 * 60 * 60 * 1000)))
    }));

    // Group by vehicle
    const vehicleMap = new Map<string, any>();
    trips.forEach(trip => {
      if (trip.vehicleId) {
        const existing = vehicleMap.get(trip.vehicleId) || {
          vehicleId: trip.vehicleId,
          vehicleInfo: `${trip.vehicle.make || ''} ${trip.vehicle.model || ''} ${trip.vehicle.year || ''}`.trim(),
          tripCount: 0,
          totalDistance: 0,
          utilizationRate: 0,
          maintenanceDue: false
        };
        
        existing.tripCount += 1;
        existing.totalDistance += trip.distance.total;
        
        vehicleMap.set(trip.vehicleId, existing);
      }
    });

    const byVehicle = Array.from(vehicleMap.values());

    // Group by purpose
    const purposeMap = new Map<string, any>();
    trips.forEach(trip => {
      const existing = purposeMap.get(trip.purpose) || {
        purpose: trip.purpose,
        tripCount: 0,
        totalDistance: 0,
        averageDistance: 0
      };
      
      existing.tripCount += 1;
      existing.totalDistance += trip.distance.total;
      existing.averageDistance = existing.totalDistance / existing.tripCount;
      
      purposeMap.set(trip.purpose, existing);
    });

    const byPurpose = Array.from(purposeMap.values());

    // Calculate trends (monthly)
    const trends = this.calculateMileageTrends(trips, startDate, endDate);

    // Generate insights
    const insights = this.generateMileageInsights(trips);

    return {
      organizationId,
      period: { startDate, endDate },
      summary: {
        totalTrips,
        totalDistance,
        totalBusinessDistance,
        totalPersonalDistance,
        totalMileageExpense,
        averageTripDistance,
        averageBusinessPercentage
      },
      byEmployee,
      byVehicle,
      byPurpose,
      trends,
      insights
    };
  }

  private async validateTripStartRequest(request: TripStartRequest, organizationId: string): Promise<void> {
    if (!request.employeeId) {
      throw new Error('Employee ID is required');
    }

    if (!request.purpose || request.purpose.trim().length === 0) {
      throw new Error('Trip purpose is required');
    }

    if (!request.startLocation.coordinates) {
      throw new Error('Start location coordinates are required');
    }

    if (request.vehicleId) {
      const vehicle = await this.getVehicleById(request.vehicleId, organizationId);
      if (!vehicle || !vehicle.isActive) {
        throw new Error('Invalid or inactive vehicle');
      }
    }
  }

  private async validateManualTripData(tripData: any, organizationId: string): Promise<void> {
    if (!tripData.employeeId) {
      throw new Error('Employee ID is required');
    }

    if (!tripData.purpose || tripData.purpose.trim().length === 0) {
      throw new Error('Trip purpose is required');
    }

    if (!tripData.manualDistance || tripData.manualDistance <= 0) {
      throw new Error('Distance must be positive');
    }

    if (tripData.manualDistance > 1000) {
      throw new Error('Distance seems unusually high (>1000 miles)');
    }

    if (!tripData.manualStartAddress || !tripData.manualEndAddress) {
      throw new Error('Start and end addresses are required');
    }
  }

  private getActiveTripForEmployee(employeeId: string, organizationId: string): MileageTrip | null {
    return this.activeTrips.get(`${organizationId}-${employeeId}`) || null;
  }

  private async getVehicleById(vehicleId: string, organizationId: string): Promise<Vehicle | null> {
    const orgVehicles = this.vehicles.get(organizationId) || [];
    return orgVehicles.find(v => v.id === vehicleId) || null;
  }

  private async getCurrentMileageRate(organizationId: string, vehicleId?: string): Promise<number> {
    const orgRates = this.mileageRates.get(organizationId) || [];
    
    // Try to find vehicle-specific rate first
    if (vehicleId) {
      const vehicleRate = orgRates.find(r => 
        r.rateType === 'VEHICLE_SPECIFIC' && 
        r.isActive && 
        r.applicableVehicleTypes?.includes(vehicleId)
      );
      if (vehicleRate) return vehicleRate.rate;
    }

    // Fall back to company standard rate
    const standardRate = orgRates.find(r => 
      r.rateType === 'COMPANY_CUSTOM' && 
      r.isActive
    );
    if (standardRate) return standardRate.rate;

    // Default IRS rate
    return 0.67; // 2024 IRS standard mileage rate
  }

  private async reverseGeocode(coordinates: GPSCoordinate): Promise<string> {
    // Mock implementation - in production, would use Google Maps or similar API
    return `${coordinates.latitude.toFixed(4)}, ${coordinates.longitude.toFixed(4)}`;
  }

  private async geocodeAddress(address: string): Promise<GPSCoordinate> {
    // Mock implementation - in production, would use Google Maps or similar API
    return {
      latitude: 40.7128 + (Math.random() - 0.5) * 0.1,
      longitude: -74.0060 + (Math.random() - 0.5) * 0.1,
      accuracy: 10,
      timestamp: new Date()
    };
  }

  private isHomeLocation(address: string): boolean {
    // Simple heuristic - in production, would compare against employee's home address
    return address.toLowerCase().includes('home') || address.toLowerCase().includes('residence');
  }

  private isOfficeLocation(address: string): boolean {
    // Simple heuristic - in production, would compare against company office addresses
    return address.toLowerCase().includes('office') || address.toLowerCase().includes('headquarters');
  }

  private calculateAverageAccuracy(coordinates: GPSCoordinate[]): number {
    if (coordinates.length === 0) return 0;
    return coordinates.reduce((sum, coord) => sum + coord.accuracy, 0) / coordinates.length;
  }

  private calculateTotalDistance(coordinates: GPSCoordinate[]): number {
    if (coordinates.length < 2) return 0;

    let totalDistance = 0;
    for (let i = 1; i < coordinates.length; i++) {
      totalDistance += this.calculateDistanceBetweenPoints(
        coordinates[i - 1],
        coordinates[i]
      );
    }

    return totalDistance;
  }

  private calculateDistanceBetweenPoints(point1: GPSCoordinate, point2: GPSCoordinate): number {
    // Haversine formula for calculating distance between two GPS points
    const R = 3959; // Earth's radius in miles
    const dLat = this.toRadians(point2.latitude - point1.latitude);
    const dLon = this.toRadians(point2.longitude - point1.longitude);
    
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(this.toRadians(point1.latitude)) * Math.cos(this.toRadians(point2.latitude)) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  private toRadians(degrees: number): number {
    return degrees * (Math.PI / 180);
  }

  private assessRouteQuality(trip: MileageTrip): 'HIGH' | 'MEDIUM' | 'LOW' {
    const avgAccuracy = trip.metadata.gpsAccuracy.average;
    const coordinateCount = trip.route.coordinates.length;
    const tripDuration = trip.endTime.getTime() - trip.startTime.getTime();
    const expectedCoordinates = Math.max(1, tripDuration / (60 * 1000)); // One per minute

    if (avgAccuracy < 20 && coordinateCount >= expectedCoordinates * 0.8) {
      return 'HIGH';
    } else if (avgAccuracy < 50 && coordinateCount >= expectedCoordinates * 0.5) {
      return 'MEDIUM';
    } else {
      return 'LOW';
    }
  }

  private calculateMileageTrends(
    trips: MileageTrip[],
    startDate: Date,
    endDate: Date
  ): Array<{ period: string; tripCount: number; totalDistance: number; mileageExpense: number }> {
    const monthlyData = new Map<string, any>();
    
    trips.forEach(trip => {
      const monthKey = trip.startTime.toISOString().substring(0, 7); // YYYY-MM
      const existing = monthlyData.get(monthKey) || {
        period: monthKey,
        tripCount: 0,
        totalDistance: 0,
        mileageExpense: 0
      };
      
      existing.tripCount += 1;
      existing.totalDistance += trip.distance.total;
      existing.mileageExpense += trip.expenses.mileageAmount;
      
      monthlyData.set(monthKey, existing);
    });

    return Array.from(monthlyData.values())
      .sort((a, b) => a.period.localeCompare(b.period));
  }

  private generateMileageInsights(trips: MileageTrip[]): MileageAnalytics['insights'] {
    // Calculate top routes
    const routeMap = new Map<string, any>();
    trips.forEach(trip => {
      const routeKey = `${trip.startLocation.address} → ${trip.endLocation.address}`;
      const existing = routeMap.get(routeKey) || {
        route: routeKey,
        frequency: 0,
        totalDistance: 0,
        averageDistance: 0
      };
      
      existing.frequency += 1;
      existing.totalDistance += trip.distance.total;
      existing.averageDistance = existing.totalDistance / existing.frequency;
      
      routeMap.set(routeKey, existing);
    });

    const topRoutes = Array.from(routeMap.values())
      .sort((a, b) => b.frequency - a.frequency)
      .slice(0, 5);

    // Calculate peak travel days
    const dayMap = new Map<string, number>();
    trips.forEach(trip => {
      const dayKey = trip.startTime.toLocaleDateString('en-US', { weekday: 'long' });
      dayMap.set(dayKey, (dayMap.get(dayKey) || 0) + 1);
    });

    const peakTravelDays = Array.from(dayMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([day]) => day);

    // Generate cost savings opportunities
    const costSavingsOpportunities = [
      {
        type: 'Route Optimization',
        description: 'Optimize frequently traveled routes to reduce distance',
        estimatedSavings: topRoutes.reduce((sum, route) => sum + (route.frequency * route.averageDistance * 0.1 * 0.67), 0)
      },
      {
        type: 'Trip Consolidation',
        description: 'Combine multiple short trips into single longer trips',
        estimatedSavings: trips.filter(t => t.distance.total < 5).length * 2.5 * 0.67
      }
    ];

    // Identify compliance issues
    const complianceIssues = [
      {
        type: 'Missing Business Justification',
        description: 'Trips without adequate business justification',
        affectedTrips: trips.filter(t => !t.businessJustification?.justification || t.businessJustification.justification.length < 10).length
      },
      {
        type: 'High Personal Usage',
        description: 'Trips with high personal mileage percentage',
        affectedTrips: trips.filter(t => (t.businessJustification?.businessPercentage || 0) < 50).length
      }
    ];

    return {
      topRoutes,
      peakTravelDays,
      costSavingsOpportunities,
      complianceIssues
    };
  }

  private initializeTestData(): void {
    // Initialize test vehicles
    const testVehicles: Vehicle[] = [
      {
        id: 'vehicle-001',
        organizationId: 'org-123',
        employeeId: 'emp-456',
        make: 'Toyota',
        model: 'Camry',
        year: 2022,
        licensePlate: 'ABC-123',
        vin: '1HGBH41JXMN109186',
        color: 'Silver',
        fuelType: 'GASOLINE',
        engineSize: '2.5L',
        transmission: 'AUTOMATIC',
        mileageRate: 0.67,
        isActive: true,
        isPersonal: false,
        isCompany: true,
        createdBy: 'admin',
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ];

    // Initialize test mileage rates
    const testRates: MileageRate[] = [
      {
        id: 'rate-001',
        organizationId: 'org-123',
        name: 'IRS Standard Rate 2024',
        rate: 0.67,
        currency: 'USD',
        unit: 'MILES',
        effectiveDate: new Date('2024-01-01'),
        isActive: true,
        rateType: 'IRS_STANDARD',
        description: 'IRS standard mileage rate for 2024',
        source: 'IRS Publication 463',
        createdBy: 'admin',
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ];

    this.vehicles.set('org-123', testVehicles);
    this.mileageRates.set('org-123', testRates);
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }
}