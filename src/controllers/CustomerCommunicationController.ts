import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { 
  CustomerCommunicationService, 
  MessageType, 
  MessagePriority, 
  ConversationStatus,
  CommunicationType,
  CommunicationChannel,
  NotificationPreferences
} from '../services/CustomerCommunicationService';
import { validationResult } from 'express-validator';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export class CustomerCommunicationController {
  private communicationService: CustomerCommunicationService;

  constructor(private em: EntityManager) {
    this.communicationService = new CustomerCommunicationService(em);
  }

  /**
   * Send in-app message
   * POST /api/communications/messages
   */
  async sendMessage(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const {
        senderId,
        senderType,
        recipientId,
        recipientType,
        content,
        subject,
        messageType,
        priority,
        conversationId,
        organizationId
      } = req.body;

      const result = await this.communicationService.sendMessage(
        senderId,
        senderType,
        recipientId,
        recipientType,
        content,
        {
          subject,
          messageType,
          priority,
          conversationId,
          organizationId
        }
      );

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error
        });
        return;
      }

      res.json({
        success: true,
        data: {
          messageId: result.messageId,
          conversationId: result.conversationId
        },
        message: 'Message sent successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Send message API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Send SMS notification
   * POST /api/communications/sms
   */
  async sendSMS(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const {
        recipientPhone,
        message,
        customerId,
        organizationId,
        relatedEntityId,
        relatedEntityType
      } = req.body;

      const result = await this.communicationService.sendSMS(
        recipientPhone,
        message,
        {
          customerId,
          organizationId,
          relatedEntityId,
          relatedEntityType
        }
      );

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error
        });
        return;
      }

      res.json({
        success: true,
        data: {
          notificationId: result.notificationId
        },
        message: 'SMS sent successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Send SMS API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get conversation messages
   * GET /api/communications/conversations/:conversationId/messages
   */
  async getConversationMessages(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { conversationId } = req.params;
      const { limit = 50, offset = 0, markAsRead = false } = req.query;
      const userId = req.headers['user-id'] as string;

      const result = await this.communicationService.getConversationMessages(
        conversationId,
        {
          limit: Number(limit),
          offset: Number(offset),
          markAsRead: markAsRead === 'true',
          userId
        }
      );

      res.json({
        success: true,
        data: {
          messages: result.messages,
          pagination: {
            totalCount: result.totalCount,
            limit: Number(limit),
            offset: Number(offset),
            hasMore: result.hasMore
          }
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Get conversation messages API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get customer conversations
   * GET /api/communications/customers/:customerId/conversations
   */
  async getCustomerConversations(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { customerId } = req.params;
      const { status, limit = 20, offset = 0 } = req.query;

      const result = await this.communicationService.getCustomerConversations(
        customerId,
        {
          status: status as ConversationStatus,
          limit: Number(limit),
          offset: Number(offset)
        }
      );

      res.json({
        success: true,
        data: {
          conversations: result.conversations,
          pagination: {
            totalCount: result.totalCount,
            limit: Number(limit),
            offset: Number(offset)
          }
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Get customer conversations API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Update notification preferences
   * PUT /api/communications/preferences/:customerId
   */
  async updateNotificationPreferences(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { customerId } = req.params;
      const preferences: Partial<NotificationPreferences> = req.body;

      const result = await this.communicationService.updateNotificationPreferences(
        customerId,
        preferences
      );

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error
        });
        return;
      }

      res.json({
        success: true,
        message: 'Notification preferences updated successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Update notification preferences API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get notification preferences
   * GET /api/communications/preferences/:customerId
   */
  async getNotificationPreferences(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { customerId } = req.params;

      const preferences = await this.communicationService.getNotificationPreferences(customerId);

      res.json({
        success: true,
        data: preferences
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Get notification preferences API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get communication history
   * GET /api/communications/customers/:customerId/history
   */
  async getCommunicationHistory(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { customerId } = req.params;
      const { 
        type, 
        channel, 
        startDate, 
        endDate, 
        limit = 50, 
        offset = 0 
      } = req.query;

      const result = await this.communicationService.getCommunicationHistory(
        customerId,
        {
          type: type as CommunicationType,
          channel: channel as CommunicationChannel,
          startDate: startDate ? new Date(startDate as string) : undefined,
          endDate: endDate ? new Date(endDate as string) : undefined,
          limit: Number(limit),
          offset: Number(offset)
        }
      );

      res.json({
        success: true,
        data: {
          history: result.history,
          pagination: {
            totalCount: result.totalCount,
            limit: Number(limit),
            offset: Number(offset)
          }
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Get communication history API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Send invoice notification
   * POST /api/communications/notifications/invoice/:invoiceId
   */
  async sendInvoiceNotification(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { invoiceId } = req.params;
      const { notificationType, customMessage } = req.body;

      const result = await this.communicationService.sendInvoiceNotification(
        invoiceId,
        notificationType,
        customMessage
      );

      res.json({
        success: result.success,
        data: {
          channels: result.channels,
          channelCount: result.channels.length,
          errors: result.errors
        },
        message: result.success 
          ? `Invoice notification sent via ${result.channels.join(', ')}`
          : 'Invoice notification failed'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Send invoice notification API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Send payment notification
   * POST /api/communications/notifications/payment/:paymentId
   */
  async sendPaymentNotification(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { paymentId } = req.params;
      const { notificationType, customMessage } = req.body;

      const result = await this.communicationService.sendPaymentNotification(
        paymentId,
        notificationType,
        customMessage
      );

      res.json({
        success: result.success,
        data: {
          channels: result.channels,
          channelCount: result.channels.length,
          errors: result.errors
        },
        message: result.success 
          ? `Payment notification sent via ${result.channels.join(', ')}`
          : 'Payment notification failed'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Send payment notification API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get unread message count
   * GET /api/communications/customers/:customerId/unread-count
   */
  async getUnreadMessageCount(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { customerId } = req.params;

      const unreadCount = await this.communicationService.getUnreadMessageCount(customerId);

      res.json({
        success: true,
        data: {
          unreadCount
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Get unread message count API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Resolve conversation
   * PUT /api/communications/conversations/:conversationId/resolve
   */
  async resolveConversation(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { conversationId } = req.params;
      const { resolvedBy, resolution } = req.body;

      const result = await this.communicationService.resolveConversation(
        conversationId,
        resolvedBy,
        resolution
      );

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error
        });
        return;
      }

      res.json({
        success: true,
        message: 'Conversation resolved successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Resolve conversation API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Search conversations
   * GET /api/communications/organizations/:organizationId/conversations/search
   */
  async searchConversations(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { organizationId } = req.params;
      const { 
        query, 
        status, 
        priority, 
        customerId, 
        limit = 20, 
        offset = 0 
      } = req.query;

      const result = await this.communicationService.searchConversations(
        organizationId,
        query as string,
        {
          status: status as ConversationStatus,
          priority: priority as MessagePriority,
          customerId: customerId as string,
          limit: Number(limit),
          offset: Number(offset)
        }
      );

      res.json({
        success: true,
        data: {
          conversations: result.conversations,
          pagination: {
            totalCount: result.totalCount,
            limit: Number(limit),
            offset: Number(offset)
          }
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Search conversations API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }
}