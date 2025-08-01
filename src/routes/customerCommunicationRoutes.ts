import { Router, Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { CustomerCommunicationController } from '../controllers/CustomerCommunicationController';
import { body, param, query } from 'express-validator';

export function createCustomerCommunicationRoutes(em: EntityManager): Router {
  const router = Router();
  const communicationController = new CustomerCommunicationController(em);

  // Validation middleware
  const validateUUID = (field: string) => [
    param(field)
      .isUUID()
      .withMessage(`${field} must be a valid UUID`)
  ];

  const validateMessage = [
    body('senderId')
      .isString()
      .notEmpty()
      .withMessage('Sender ID is required'),
    body('senderType')
      .isIn(['customer', 'organization', 'system'])
      .withMessage('Sender type must be customer, organization, or system'),
    body('recipientId')
      .isString()
      .notEmpty()
      .withMessage('Recipient ID is required'),
    body('recipientType')
      .isIn(['customer', 'organization'])
      .withMessage('Recipient type must be customer or organization'),
    body('content')
      .isString()
      .isLength({ min: 1, max: 5000 })
      .withMessage('Content must be between 1 and 5000 characters'),
    body('subject')
      .optional()
      .isString()
      .isLength({ max: 200 })
      .withMessage('Subject must not exceed 200 characters'),
    body('messageType')
      .optional()
      .isIn(['general', 'invoice_inquiry', 'payment_inquiry', 'support_request', 'billing_dispute', 'account_update', 'system_notification'])
      .withMessage('Invalid message type'),
    body('priority')
      .optional()
      .isIn(['low', 'normal', 'high', 'urgent'])
      .withMessage('Priority must be low, normal, high, or urgent'),
    body('conversationId')
      .optional()
      .isUUID()
      .withMessage('Conversation ID must be a valid UUID'),
    body('organizationId')
      .isUUID()
      .withMessage('Organization ID must be a valid UUID')
  ];

  const validateSMS = [
    body('recipientPhone')
      .isMobilePhone('any')
      .withMessage('Recipient phone must be a valid mobile phone number'),
    body('message')
      .isString()
      .isLength({ min: 1, max: 160 })
      .withMessage('Message must be between 1 and 160 characters'),
    body('customerId')
      .optional()
      .isUUID()
      .withMessage('Customer ID must be a valid UUID'),
    body('organizationId')
      .isUUID()
      .withMessage('Organization ID must be a valid UUID'),
    body('relatedEntityId')
      .optional()
      .isUUID()
      .withMessage('Related entity ID must be a valid UUID'),
    body('relatedEntityType')
      .optional()
      .isIn(['invoice', 'payment', 'customer'])
      .withMessage('Related entity type must be invoice, payment, or customer')
  ];

  const validateNotificationPreferences = [
    body('emailEnabled')
      .optional()
      .isBoolean()
      .withMessage('emailEnabled must be a boolean'),
    body('smsEnabled')
      .optional()
      .isBoolean()
      .withMessage('smsEnabled must be a boolean'),
    body('inAppEnabled')
      .optional()
      .isBoolean()
      .withMessage('inAppEnabled must be a boolean'),
    body('phoneNumber')
      .optional()
      .isMobilePhone('any')
      .withMessage('phoneNumber must be a valid mobile phone number'),
    body('preferences')
      .optional()
      .isObject()
      .withMessage('preferences must be an object'),
    body('quietHours')
      .optional()
      .isObject()
      .withMessage('quietHours must be an object'),
    body('quietHours.enabled')
      .optional()
      .isBoolean()
      .withMessage('quietHours.enabled must be a boolean'),
    body('quietHours.startTime')
      .optional()
      .matches(/^([01]?[0-9]|2[0-3]):[0-5][0-9]$/)
      .withMessage('quietHours.startTime must be in HH:MM format'),
    body('quietHours.endTime')
      .optional()
      .matches(/^([01]?[0-9]|2[0-3]):[0-5][0-9]$/)
      .withMessage('quietHours.endTime must be in HH:MM format'),
    body('quietHours.timezone')
      .optional()
      .isString()
      .withMessage('quietHours.timezone must be a valid timezone string')
  ];

  const validateInvoiceNotification = [
    body('notificationType')
      .isIn(['created', 'reminder', 'overdue'])
      .withMessage('Notification type must be created, reminder, or overdue'),
    body('customMessage')
      .optional()
      .isString()
      .isLength({ max: 500 })
      .withMessage('Custom message must not exceed 500 characters')
  ];

  const validatePaymentNotification = [
    body('notificationType')
      .isIn(['received', 'failed', 'refunded'])
      .withMessage('Notification type must be received, failed, or refunded'),
    body('customMessage')
      .optional()
      .isString()
      .isLength({ max: 500 })
      .withMessage('Custom message must not exceed 500 characters')
  ];

  const validateResolveConversation = [
    body('resolvedBy')
      .isString()
      .notEmpty()
      .withMessage('resolvedBy is required'),
    body('resolution')
      .optional()
      .isString()
      .isLength({ max: 1000 })
      .withMessage('Resolution must not exceed 1000 characters')
  ];

  const validatePagination = [
    query('limit')
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage('Limit must be between 1 and 100'),
    query('offset')
      .optional()
      .isInt({ min: 0 })
      .withMessage('Offset must be a non-negative integer')
  ];

  const validateConversationQuery = [
    query('markAsRead')
      .optional()
      .isBoolean()
      .withMessage('markAsRead must be a boolean'),
    ...validatePagination
  ];

  const validateHistoryQuery = [
    query('type')
      .optional()
      .isIn(['invoice_notification', 'payment_notification', 'reminder', 'marketing', 'support', 'system'])
      .withMessage('Invalid communication type'),
    query('channel')
      .optional()
      .isIn(['email', 'sms', 'in_app', 'phone', 'mail'])
      .withMessage('Invalid communication channel'),
    query('startDate')
      .optional()
      .isISO8601()
      .withMessage('startDate must be a valid ISO 8601 date'),
    query('endDate')
      .optional()
      .isISO8601()
      .withMessage('endDate must be a valid ISO 8601 date'),
    ...validatePagination
  ];

  const validateSearchQuery = [
    query('query')
      .isString()
      .isLength({ min: 1, max: 100 })
      .withMessage('Search query must be between 1 and 100 characters'),
    query('status')
      .optional()
      .isIn(['open', 'in_progress', 'waiting_customer', 'waiting_organization', 'resolved', 'closed'])
      .withMessage('Invalid conversation status'),
    query('priority')
      .optional()
      .isIn(['low', 'normal', 'high', 'urgent'])
      .withMessage('Invalid priority'),
    query('customerId')
      .optional()
      .isUUID()
      .withMessage('Customer ID must be a valid UUID'),
    ...validatePagination
  ];

  // Message Routes
  router.post(
    '/messages',
    validateMessage,
    (req: Request, res: Response) => communicationController.sendMessage(req, res)
  );

  // SMS Routes
  router.post(
    '/sms',
    validateSMS,
    (req: Request, res: Response) => communicationController.sendSMS(req, res)
  );

  // Conversation Routes
  router.get(
    '/conversations/:conversationId/messages',
    [...validateUUID('conversationId'), ...validateConversationQuery],
    (req: Request, res: Response) => communicationController.getConversationMessages(req, res)
  );

  router.put(
    '/conversations/:conversationId/resolve',
    [...validateUUID('conversationId'), ...validateResolveConversation],
    (req: Request, res: Response) => communicationController.resolveConversation(req, res)
  );

  // Customer Routes
  router.get(
    '/customers/:customerId/conversations',
    [...validateUUID('customerId'), ...validatePagination],
    (req: Request, res: Response) => communicationController.getCustomerConversations(req, res)
  );

  router.get(
    '/customers/:customerId/history',
    [...validateUUID('customerId'), ...validateHistoryQuery],
    (req: Request, res: Response) => communicationController.getCommunicationHistory(req, res)
  );

  router.get(
    '/customers/:customerId/unread-count',
    validateUUID('customerId'),
    (req: Request, res: Response) => communicationController.getUnreadMessageCount(req, res)
  );

  // Notification Preferences Routes
  router.get(
    '/preferences/:customerId',
    validateUUID('customerId'),
    (req: Request, res: Response) => communicationController.getNotificationPreferences(req, res)
  );

  router.put(
    '/preferences/:customerId',
    [...validateUUID('customerId'), ...validateNotificationPreferences],
    (req: Request, res: Response) => communicationController.updateNotificationPreferences(req, res)
  );

  // Automated Notification Routes
  router.post(
    '/notifications/invoice/:invoiceId',
    [...validateUUID('invoiceId'), ...validateInvoiceNotification],
    (req: Request, res: Response) => communicationController.sendInvoiceNotification(req, res)
  );

  router.post(
    '/notifications/payment/:paymentId',
    [...validateUUID('paymentId'), ...validatePaymentNotification],
    (req: Request, res: Response) => communicationController.sendPaymentNotification(req, res)
  );

  // Organization Routes
  router.get(
    '/organizations/:organizationId/conversations/search',
    [...validateUUID('organizationId'), ...validateSearchQuery],
    (req: Request, res: Response) => communicationController.searchConversations(req, res)
  );

  return router;
}