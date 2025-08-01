import { EntityManager } from "@mikro-orm/core";
import { Customer } from "../models/Customer";
import { Invoice } from "../models/Invoice";
import { Payment } from "../models/Payment";
import { Organization } from "../models/Organization";
import { logger, LogCategory, LogLevel } from "../utils/logger";

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderType: "customer" | "organization" | "system";
  recipientId: string;
  recipientType: "customer" | "organization";
  subject?: string;
  content: string;
  messageType: MessageType;
  status: MessageStatus;
  priority: MessagePriority;
  attachments?: MessageAttachment[];
  metadata?: Record<string, any>;
  readAt?: Date;
  repliedAt?: Date;
  organizationId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Conversation {
  id: string;
  customerId: string;
  organizationId: string;
  subject: string;
  status: ConversationStatus;
  priority: MessagePriority;
  lastMessageAt: Date;
  messageCount: number;
  unreadCount: number;
  tags: string[];
  assignedTo?: string;
  metadata?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

export interface MessageAttachment {
  id: string;
  filename: string;
  originalName: string;
  mimeType: string;
  size: number;
  url: string;
  uploadedAt: Date;
}

export interface SMSNotification {
  id: string;
  recipientPhone: string;
  message: string;
  status: SMSStatus;
  sentAt?: Date;
  deliveredAt?: Date;
  errorMessage?: string;
  cost?: number;
  providerId?: string;
  organizationId: string;
  customerId?: string;
  relatedEntityId?: string;
  relatedEntityType?: "invoice" | "payment" | "customer";
  createdAt: Date;
}

export interface NotificationPreferences {
  customerId: string;
  emailEnabled: boolean;
  smsEnabled: boolean;
  inAppEnabled: boolean;
  phoneNumber?: string;
  preferences: {
    invoiceCreated: NotificationChannels;
    invoiceReminder: NotificationChannels;
    invoiceOverdue: NotificationChannels;
    paymentReceived: NotificationChannels;
    paymentFailed: NotificationChannels;
    generalMessages: NotificationChannels;
    marketingMessages: NotificationChannels;
  };
  quietHours?: {
    enabled: boolean;
    startTime: string; // HH:MM format
    endTime: string; // HH:MM format
    timezone: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

export interface NotificationChannels {
  email: boolean;
  sms: boolean;
  inApp: boolean;
}

export interface CommunicationHistory {
  id: string;
  customerId: string;
  organizationId: string;
  type: CommunicationType;
  channel: CommunicationChannel;
  subject?: string;
  content: string;
  status: CommunicationStatus;
  sentAt?: Date;
  deliveredAt?: Date;
  readAt?: Date;
  respondedAt?: Date;
  relatedEntityId?: string;
  relatedEntityType?: "invoice" | "payment" | "customer";
  metadata?: Record<string, any>;
  createdAt: Date;
}

export enum MessageType {
  GENERAL = "general",
  INVOICE_INQUIRY = "invoice_inquiry",
  PAYMENT_INQUIRY = "payment_inquiry",
  SUPPORT_REQUEST = "support_request",
  BILLING_DISPUTE = "billing_dispute",
  ACCOUNT_UPDATE = "account_update",
  SYSTEM_NOTIFICATION = "system_notification",
}

export enum MessageStatus {
  DRAFT = "draft",
  SENT = "sent",
  DELIVERED = "delivered",
  READ = "read",
  REPLIED = "replied",
  FAILED = "failed",
}

export enum MessagePriority {
  LOW = "low",
  NORMAL = "normal",
  HIGH = "high",
  URGENT = "urgent",
}

export enum ConversationStatus {
  OPEN = "open",
  IN_PROGRESS = "in_progress",
  WAITING_CUSTOMER = "waiting_customer",
  WAITING_ORGANIZATION = "waiting_organization",
  RESOLVED = "resolved",
  CLOSED = "closed",
}

export enum SMSStatus {
  PENDING = "pending",
  SENT = "sent",
  DELIVERED = "delivered",
  FAILED = "failed",
  UNDELIVERED = "undelivered",
}

export enum CommunicationType {
  INVOICE_NOTIFICATION = "invoice_notification",
  PAYMENT_NOTIFICATION = "payment_notification",
  REMINDER = "reminder",
  MARKETING = "marketing",
  SUPPORT = "support",
  SYSTEM = "system",
}

export enum CommunicationChannel {
  EMAIL = "email",
  SMS = "sms",
  IN_APP = "in_app",
  PHONE = "phone",
  MAIL = "mail",
}

export enum CommunicationStatus {
  PENDING = "pending",
  SENT = "sent",
  DELIVERED = "delivered",
  READ = "read",
  RESPONDED = "responded",
  FAILED = "failed",
}

export class CustomerCommunicationService {
  private smsQueue: SMSNotification[] = [];
  private isProcessingSMS = false;

  constructor(private em: EntityManager) {
    this.startSMSProcessor();
  }

  /**
   * Send in-app message to customer
   */
  async sendMessage(
    senderId: string,
    senderType: "customer" | "organization" | "system",
    recipientId: string,
    recipientType: "customer" | "organization",
    content: string,
    options: {
      subject?: string;
      messageType?: MessageType;
      priority?: MessagePriority;
      conversationId?: string;
      attachments?: MessageAttachment[];
      organizationId: string;
    }
  ): Promise<{
    success: boolean;
    messageId?: string;
    conversationId?: string;
    error?: string;
  }> {
    try {
      // Create or get conversation
      let conversationId = options.conversationId;
      if (!conversationId) {
        const conversation = await this.createConversation(
          recipientType === "customer" ? recipientId : senderId,
          options.organizationId,
          options.subject || "New Message",
          options.priority || MessagePriority.NORMAL
        );
        conversationId = conversation.id;
      }

      // Create message
      const message: Message = {
        id: this.generateId("msg"),
        conversationId,
        senderId,
        senderType,
        recipientId,
        recipientType,
        subject: options.subject,
        content,
        messageType: options.messageType || MessageType.GENERAL,
        status: MessageStatus.SENT,
        priority: options.priority || MessagePriority.NORMAL,
        attachments: options.attachments,
        organizationId: options.organizationId,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      // In production, save to database
      await this.saveMessage(message);

      // Update conversation
      await this.updateConversation(conversationId, {
        lastMessageAt: new Date(),
        messageCount: 1, // Would increment in production
        unreadCount: recipientType === "customer" ? 1 : 0,
      });

      // Log communication history
      await this.logCommunication({
        customerId: recipientType === "customer" ? recipientId : senderId,
        organizationId: options.organizationId,
        type: this.mapMessageTypeToCommunicationType(
          options.messageType || MessageType.GENERAL
        ),
        channel: CommunicationChannel.IN_APP,
        subject: options.subject,
        content,
        status: CommunicationStatus.SENT,
        sentAt: new Date(),
      });

      logger.log(
        LogLevel.INFO,
        LogCategory.API,
        "In-app message sent",
        undefined,
        undefined,
        {
          messageId: message.id,
          conversationId,
          senderType,
          recipientType,
          messageType: options.messageType,
        }
      );

      return {
        success: true,
        messageId: message.id,
        conversationId,
      };
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Failed to send in-app message",
        undefined,
        error instanceof Error ? error : undefined
      );
      return {
        success: false,
        error:
          error instanceof Error ? error.message : "Failed to send message",
      };
    }
  }

  /**
   * Send SMS notification
   */
  async sendSMS(
    recipientPhone: string,
    message: string,
    options: {
      customerId?: string;
      organizationId: string;
      relatedEntityId?: string;
      relatedEntityType?: "invoice" | "payment" | "customer";
    }
  ): Promise<{ success: boolean; notificationId?: string; error?: string }> {
    try {
      // Check if customer has SMS enabled
      if (options.customerId) {
        const preferences = await this.getNotificationPreferences(
          options.customerId
        );
        if (!preferences.smsEnabled) {
          return {
            success: false,
            error: "SMS notifications disabled for customer",
          };
        }

        // Check quiet hours
        if (
          preferences.quietHours?.enabled &&
          this.isInQuietHours(preferences.quietHours)
        ) {
          return {
            success: false,
            error: "Message not sent due to quiet hours",
          };
        }
      }

      const smsNotification: SMSNotification = {
        id: this.generateId("sms"),
        recipientPhone,
        message,
        status: SMSStatus.PENDING,
        organizationId: options.organizationId,
        customerId: options.customerId,
        relatedEntityId: options.relatedEntityId,
        relatedEntityType: options.relatedEntityType,
        createdAt: new Date(),
      };

      // Queue for sending
      this.smsQueue.push(smsNotification);

      // Log communication history
      if (options.customerId) {
        await this.logCommunication({
          customerId: options.customerId,
          organizationId: options.organizationId,
          type: CommunicationType.SYSTEM,
          channel: CommunicationChannel.SMS,
          content: message,
          status: CommunicationStatus.PENDING,
          relatedEntityId: options.relatedEntityId,
          relatedEntityType: options.relatedEntityType,
        });
      }

      return {
        success: true,
        notificationId: smsNotification.id,
      };
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Failed to send SMS",
        undefined,
        error instanceof Error ? error : undefined
      );
      return {
        success: false,
        error: error instanceof Error ? error.message : "Failed to send SMS",
      };
    }
  }

  /**
   * Get conversation messages
   */
  async getConversationMessages(
    conversationId: string,
    options: {
      limit?: number;
      offset?: number;
      markAsRead?: boolean;
      userId?: string;
    } = {}
  ): Promise<{ messages: Message[]; totalCount: number; hasMore: boolean }> {
    try {
      // In production, query from database
      const messages: Message[] = [];
      const totalCount = 0;

      // Mark messages as read if requested
      if (options.markAsRead && options.userId) {
        await this.markMessagesAsRead(conversationId, options.userId);
      }

      return {
        messages,
        totalCount,
        hasMore: totalCount > (options.offset || 0) + messages.length,
      };
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Failed to get conversation messages",
        undefined,
        error instanceof Error ? error : undefined
      );
      throw error;
    }
  }

  /**
   * Get customer conversations
   */
  async getCustomerConversations(
    customerId: string,
    options: {
      status?: ConversationStatus;
      limit?: number;
      offset?: number;
    } = {}
  ): Promise<{ conversations: Conversation[]; totalCount: number }> {
    try {
      // In production, query from database
      const conversations: Conversation[] = [];
      const totalCount = 0;

      return {
        conversations,
        totalCount,
      };
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Failed to get customer conversations",
        undefined,
        error instanceof Error ? error : undefined
      );
      throw error;
    }
  }

  /**
   * Update notification preferences
   */
  async updateNotificationPreferences(
    customerId: string,
    preferences: Partial<NotificationPreferences>
  ): Promise<{ success: boolean; error?: string }> {
    try {
      // In production, update in database
      logger.log(
        LogLevel.INFO,
        LogCategory.API,
        "Notification preferences updated",
        undefined,
        undefined,
        {
          customerId,
          preferences,
        }
      );

      return { success: true };
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Failed to update notification preferences",
        undefined,
        error instanceof Error ? error : undefined
      );
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Failed to update preferences",
      };
    }
  }

  /**
   * Get notification preferences
   */
  async getNotificationPreferences(
    customerId: string
  ): Promise<NotificationPreferences> {
    try {
      // In production, query from database
      // For now, return default preferences
      return {
        customerId,
        emailEnabled: true,
        smsEnabled: true,
        inAppEnabled: true,
        phoneNumber: "+1234567890", // Mock phone number
        preferences: {
          invoiceCreated: { email: true, sms: true, inApp: true },
          invoiceReminder: { email: true, sms: true, inApp: true },
          invoiceOverdue: { email: true, sms: true, inApp: true },
          paymentReceived: { email: true, sms: false, inApp: true },
          paymentFailed: { email: true, sms: true, inApp: true },
          generalMessages: { email: true, sms: false, inApp: true },
          marketingMessages: { email: false, sms: false, inApp: false },
        },
        quietHours: {
          enabled: true,
          startTime: "22:00",
          endTime: "08:00",
          timezone: "America/New_York",
        },
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Failed to get notification preferences",
        undefined,
        error instanceof Error ? error : undefined
      );
      throw error;
    }
  }

  /**
   * Get communication history for customer
   */
  async getCommunicationHistory(
    customerId: string,
    options: {
      type?: CommunicationType;
      channel?: CommunicationChannel;
      startDate?: Date;
      endDate?: Date;
      limit?: number;
      offset?: number;
    } = {}
  ): Promise<{ history: CommunicationHistory[]; totalCount: number }> {
    try {
      // In production, query from database with filters
      const history: CommunicationHistory[] = [];
      const totalCount = 0;

      return {
        history,
        totalCount,
      };
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Failed to get communication history",
        undefined,
        error instanceof Error ? error : undefined
      );
      throw error;
    }
  }

  /**
   * Send automated invoice notification
   */
  async sendInvoiceNotification(
    invoiceId: string,
    notificationType: "created" | "reminder" | "overdue",
    customMessage?: string
  ): Promise<{ success: boolean; channels: string[]; errors: string[] }> {
    try {
      const invoice = await this.em.findOne(
        Invoice,
        { id: invoiceId },
        {
          populate: ["customer", "organization"],
        }
      );

      if (!invoice) {
        return { success: false, channels: [], errors: ["Invoice not found"] };
      }

      const preferences = await this.getNotificationPreferences(
        invoice.customer.id
      );
      const channels: string[] = [];
      const errors: string[] = [];

      // Determine which channels to use based on notification type
      const channelPrefs = this.getChannelPreferences(
        preferences,
        notificationType
      );

      // Send email notification
      if (channelPrefs.email) {
        try {
          // Would integrate with EmailNotificationService
          channels.push("email");
        } catch (error) {
          errors.push(
            `Email failed: ${
              error instanceof Error ? error.message : "Unknown error"
            }`
          );
        }
      }

      // Send SMS notification
      if (channelPrefs.sms && preferences.phoneNumber) {
        try {
          const message =
            customMessage ||
            this.generateInvoiceMessage(invoice, notificationType);
          const result = await this.sendSMS(preferences.phoneNumber, message, {
            customerId: invoice.customer.id,
            organizationId: invoice.organization.id,
            relatedEntityId: invoice.id,
            relatedEntityType: "invoice",
          });

          if (result.success) {
            channels.push("sms");
          } else {
            errors.push(`SMS failed: ${result.error}`);
          }
        } catch (error) {
          errors.push(
            `SMS failed: ${
              error instanceof Error ? error.message : "Unknown error"
            }`
          );
        }
      }

      // Send in-app notification
      if (channelPrefs.inApp) {
        try {
          const subject = `Invoice ${notificationType}: #${invoice.invoiceNumber}`;
          const content =
            customMessage ||
            this.generateInvoiceMessage(invoice, notificationType);

          const result = await this.sendMessage(
            "system",
            "system",
            invoice.customer.id,
            "customer",
            content,
            {
              subject,
              messageType: MessageType.INVOICE_INQUIRY,
              priority:
                notificationType === "overdue"
                  ? MessagePriority.HIGH
                  : MessagePriority.NORMAL,
              organizationId: invoice.organization.id,
            }
          );

          if (result.success) {
            channels.push("in_app");
          } else {
            errors.push(`In-app failed: ${result.error}`);
          }
        } catch (error) {
          errors.push(
            `In-app failed: ${
              error instanceof Error ? error.message : "Unknown error"
            }`
          );
        }
      }

      return {
        success: channels.length > 0,
        channels,
        errors,
      };
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Failed to send invoice notification",
        undefined,
        error instanceof Error ? error : undefined
      );
      return {
        success: false,
        channels: [],
        errors: [
          error instanceof Error
            ? error.message
            : "Failed to send notification",
        ],
      };
    }
  }
  /**
   * Send automated payment notification
   */
  async sendPaymentNotification(
    paymentId: string,
    notificationType: "received" | "failed" | "refunded",
    customMessage?: string
  ): Promise<{ success: boolean; channels: string[]; errors: string[] }> {
    try {
      const payment = await this.em.findOne(
        Payment,
        { id: paymentId },
        {
          populate: ["customer", "organization", "invoice"],
        }
      );

      if (!payment) {
        return { success: false, channels: [], errors: ["Payment not found"] };
      }

      const preferences = await this.getNotificationPreferences(
        payment.customer.id
      );
      const channels: string[] = [];
      const errors: string[] = [];

      // Determine which channels to use based on notification type
      const channelPrefs = this.getChannelPreferences(
        preferences,
        notificationType
      );

      // Send email notification
      if (channelPrefs.email) {
        try {
          // Would integrate with EmailNotificationService
          channels.push("email");
        } catch (error) {
          errors.push(
            `Email failed: ${
              error instanceof Error ? error.message : "Unknown error"
            }`
          );
        }
      }

      // Send SMS notification
      if (channelPrefs.sms && preferences.phoneNumber) {
        try {
          const message =
            customMessage ||
            this.generatePaymentMessage(payment, notificationType);
          const result = await this.sendSMS(preferences.phoneNumber, message, {
            customerId: payment.customer.id,
            organizationId: payment.organization.id,
            relatedEntityId: payment.id,
            relatedEntityType: "payment",
          });

          if (result.success) {
            channels.push("sms");
          } else {
            errors.push(`SMS failed: ${result.error}`);
          }
        } catch (error) {
          errors.push(
            `SMS failed: ${
              error instanceof Error ? error.message : "Unknown error"
            }`
          );
        }
      }

      // Send in-app notification
      if (channelPrefs.inApp) {
        try {
          const subject = `Payment ${notificationType}: $${payment.amount.toFixed(
            2
          )}`;
          const content =
            customMessage ||
            this.generatePaymentMessage(payment, notificationType);

          const result = await this.sendMessage(
            "system",
            "system",
            payment.customer.id,
            "customer",
            content,
            {
              subject,
              messageType: MessageType.PAYMENT_INQUIRY,
              priority:
                notificationType === "failed"
                  ? MessagePriority.HIGH
                  : MessagePriority.NORMAL,
              organizationId: payment.organization.id,
            }
          );

          if (result.success) {
            channels.push("in_app");
          } else {
            errors.push(`In-app failed: ${result.error}`);
          }
        } catch (error) {
          errors.push(
            `In-app failed: ${
              error instanceof Error ? error.message : "Unknown error"
            }`
          );
        }
      }

      return {
        success: channels.length > 0,
        channels,
        errors,
      };
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Failed to send payment notification",
        undefined,
        error instanceof Error ? error : undefined
      );
      return {
        success: false,
        channels: [],
        errors: [
          error instanceof Error
            ? error.message
            : "Failed to send notification",
        ],
      };
    }
  }

  /**
   * Get unread message count for customer
   */
  async getUnreadMessageCount(customerId: string): Promise<number> {
    try {
      // In production, query from database
      return 0;
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Failed to get unread message count",
        undefined,
        error instanceof Error ? error : undefined
      );
      return 0;
    }
  }

  /**
   * Mark conversation as resolved
   */
  async resolveConversation(
    conversationId: string,
    resolvedBy: string,
    resolution?: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      await this.updateConversation(conversationId, {
        status: ConversationStatus.RESOLVED,
        updatedAt: new Date(),
      });

      logger.log(
        LogLevel.INFO,
        LogCategory.API,
        "Conversation resolved",
        undefined,
        undefined,
        {
          conversationId,
          resolvedBy,
          resolution,
        }
      );

      return { success: true };
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Failed to resolve conversation",
        undefined,
        error instanceof Error ? error : undefined
      );
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Failed to resolve conversation",
      };
    }
  }

  /**
   * Search conversations
   */
  async searchConversations(
    organizationId: string,
    query: string,
    options: {
      status?: ConversationStatus;
      priority?: MessagePriority;
      customerId?: string;
      limit?: number;
      offset?: number;
    } = {}
  ): Promise<{ conversations: Conversation[]; totalCount: number }> {
    try {
      // In production, implement full-text search
      const conversations: Conversation[] = [];
      const totalCount = 0;

      return {
        conversations,
        totalCount,
      };
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Failed to search conversations",
        undefined,
        error instanceof Error ? error : undefined
      );
      throw error;
    }
  }

  // Private helper methods
  private async createConversation(
    customerId: string,
    organizationId: string,
    subject: string,
    priority: MessagePriority
  ): Promise<Conversation> {
    const conversation: Conversation = {
      id: this.generateId("conv"),
      customerId,
      organizationId,
      subject,
      status: ConversationStatus.OPEN,
      priority,
      lastMessageAt: new Date(),
      messageCount: 0,
      unreadCount: 0,
      tags: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    // In production, save to database
    await this.saveConversation(conversation);

    return conversation;
  }

  private async updateConversation(
    conversationId: string,
    updates: Partial<Conversation>
  ): Promise<void> {
    // In production, update in database
    logger.log(
      LogLevel.DEBUG,
      LogCategory.API,
      "Conversation updated",
      undefined,
      undefined,
      {
        conversationId,
        updates,
      }
    );
  }

  private async saveMessage(message: Message): Promise<void> {
    // In production, save to database
    logger.log(
      LogLevel.DEBUG,
      LogCategory.API,
      "Message saved",
      undefined,
      undefined,
      {
        messageId: message.id,
        conversationId: message.conversationId,
      }
    );
  }

  private async saveConversation(conversation: Conversation): Promise<void> {
    // In production, save to database
    logger.log(
      LogLevel.DEBUG,
      LogCategory.API,
      "Conversation saved",
      undefined,
      undefined,
      {
        conversationId: conversation.id,
        customerId: conversation.customerId,
      }
    );
  }

  private async markMessagesAsRead(
    conversationId: string,
    userId: string
  ): Promise<void> {
    // In production, update messages in database
    logger.log(
      LogLevel.DEBUG,
      LogCategory.API,
      "Messages marked as read",
      undefined,
      undefined,
      {
        conversationId,
        userId,
      }
    );
  }

  private async logCommunication(
    communication: Omit<CommunicationHistory, "id" | "createdAt">
  ): Promise<void> {
    const history: CommunicationHistory = {
      id: this.generateId("comm"),
      ...communication,
      createdAt: new Date(),
    };

    // In production, save to database
    logger.log(
      LogLevel.DEBUG,
      LogCategory.API,
      "Communication logged",
      undefined,
      undefined,
      {
        communicationId: history.id,
        type: history.type,
        channel: history.channel,
      }
    );
  }

  private startSMSProcessor(): void {
    setInterval(async () => {
      if (!this.isProcessingSMS && this.smsQueue.length > 0) {
        await this.processSMSQueue();
      }
    }, 5000); // Process SMS queue every 5 seconds
  }

  private async processSMSQueue(): Promise<void> {
    this.isProcessingSMS = true;

    try {
      const batch = this.smsQueue.splice(0, 3); // Process 3 SMS at a time

      for (const sms of batch) {
        await this.sendSMSNotification(sms);
      }
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "SMS queue processing failed",
        undefined,
        error instanceof Error ? error : undefined
      );
    } finally {
      this.isProcessingSMS = false;
    }
  }

  private async sendSMSNotification(
    notification: SMSNotification
  ): Promise<void> {
    try {
      // Mock SMS sending - in production, integrate with SMS provider
      const success = Math.random() > 0.1; // 90% success rate

      if (success) {
        notification.status = SMSStatus.SENT;
        notification.sentAt = new Date();
        notification.cost = 0.01; // Mock cost

        // Simulate delivery after a delay
        setTimeout(() => {
          notification.status = SMSStatus.DELIVERED;
          notification.deliveredAt = new Date();
        }, 2000);

        logger.log(
          LogLevel.INFO,
          LogCategory.API,
          "SMS notification sent",
          undefined,
          undefined,
          {
            notificationId: notification.id,
            recipientPhone: this.maskPhoneNumber(notification.recipientPhone),
            cost: notification.cost,
          }
        );

        // Update communication history
        if (notification.customerId) {
          await this.logCommunication({
            customerId: notification.customerId,
            organizationId: notification.organizationId,
            type: CommunicationType.SYSTEM,
            channel: CommunicationChannel.SMS,
            content: notification.message,
            status: CommunicationStatus.SENT,
            sentAt: notification.sentAt,
            relatedEntityId: notification.relatedEntityId,
            relatedEntityType: notification.relatedEntityType,
          });
        }
      } else {
        notification.status = SMSStatus.FAILED;
        notification.errorMessage = "Mock SMS failure";

        logger.log(
          LogLevel.WARN,
          LogCategory.API,
          "SMS notification failed",
          undefined,
          undefined,
          {
            notificationId: notification.id,
            error: notification.errorMessage,
          }
        );
      }
    } catch (error) {
      notification.status = SMSStatus.FAILED;
      notification.errorMessage =
        error instanceof Error ? error.message : "Unknown error";

      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "SMS notification error",
        undefined,
        error instanceof Error ? error : undefined
      );
    }
  }

  private getChannelPreferences(
    preferences: NotificationPreferences,
    notificationType: string
  ): NotificationChannels {
    switch (notificationType) {
      case "created":
        return preferences.preferences.invoiceCreated;
      case "reminder":
        return preferences.preferences.invoiceReminder;
      case "overdue":
        return preferences.preferences.invoiceOverdue;
      case "received":
        return preferences.preferences.paymentReceived;
      case "failed":
        return preferences.preferences.paymentFailed;
      default:
        return preferences.preferences.generalMessages;
    }
  }

  private generateInvoiceMessage(
    invoice: Invoice,
    notificationType: string
  ): string {
    const messages = {
      created: `New invoice #${
        invoice.invoiceNumber
      } for $${invoice.total.toFixed(2)} from ${
        invoice.organization.name
      }. Due: ${invoice.dueDate.toLocaleDateString()}`,
      reminder: `Reminder: Invoice #${
        invoice.invoiceNumber
      } for $${invoice.total.toFixed(
        2
      )} is due ${invoice.dueDate.toLocaleDateString()}`,
      overdue: `OVERDUE: Invoice #${
        invoice.invoiceNumber
      } for $${invoice.total.toFixed(2)} is past due. Please pay immediately.`,
    };

    return (
      messages[notificationType as keyof typeof messages] || messages.created
    );
  }

  private generatePaymentMessage(
    payment: Payment,
    notificationType: string
  ): string {
    const messages = {
      received: `Payment received! $${payment.amount.toFixed(2)} for invoice #${
        payment.invoice?.invoiceNumber || "N/A"
      }. Thank you!`,
      failed: `Payment failed for invoice #${
        payment.invoice?.invoiceNumber || "N/A"
      }. Please try again or contact support.`,
      refunded: `Refund processed: $${payment.amount.toFixed(2)} for invoice #${
        payment.invoice?.invoiceNumber || "N/A"
      }. Funds will appear in 3-5 business days.`,
    };

    return (
      messages[notificationType as keyof typeof messages] || messages.received
    );
  }

  private mapMessageTypeToCommunicationType(
    messageType: MessageType
  ): CommunicationType {
    switch (messageType) {
      case MessageType.INVOICE_INQUIRY:
        return CommunicationType.INVOICE_NOTIFICATION;
      case MessageType.PAYMENT_INQUIRY:
        return CommunicationType.PAYMENT_NOTIFICATION;
      case MessageType.SUPPORT_REQUEST:
        return CommunicationType.SUPPORT;
      case MessageType.SYSTEM_NOTIFICATION:
        return CommunicationType.SYSTEM;
      default:
        return CommunicationType.SUPPORT;
    }
  }

  private isInQuietHours(quietHours: {
    startTime: string;
    endTime: string;
    timezone: string;
  }): boolean {
    try {
      const now = new Date();
      const currentTime = now
        .toLocaleTimeString("en-US", {
          hour12: false,
          timeZone: quietHours.timezone,
        })
        .substring(0, 5);

      const start = quietHours.startTime;
      const end = quietHours.endTime;

      // Handle overnight quiet hours (e.g., 22:00 to 08:00)
      if (start > end) {
        return currentTime >= start || currentTime <= end;
      } else {
        return currentTime >= start && currentTime <= end;
      }
    } catch (error) {
      logger.log(
        LogLevel.WARN,
        LogCategory.API,
        "Failed to check quiet hours",
        undefined,
        error instanceof Error ? error : undefined
      );
      return false;
    }
  }

  private maskPhoneNumber(phone: string): string {
    if (phone.length <= 4) return phone;
    return phone.substring(0, 3) + "***" + phone.substring(phone.length - 4);
  }

  private generateId(prefix: string): string {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}
